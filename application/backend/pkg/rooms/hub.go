package rooms

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/valentin-kaiser/go-core/apperror"
	api "github.com/valentin-kaiser/mingo/pkg/proto/api/v1"
)

const (
	// codeAlphabet has 32 symbols and leaves out 0, 1, I and O, so a code can
	// be read from a board. 32 divides 256, so masking a random byte is unbiased.
	codeAlphabet     = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	codeLength       = 6
	codeMask         = 31
	codeAttempts     = 20
	tokenBytes       = 16
	rateWindow       = time.Second
	hostIDPrefix     = "h"
	participantIDKey = "p"
)

// Hub keeps all open rooms in memory. Nothing is written to disk.
type Hub struct {
	mutex sync.Mutex
	rooms map[string]*room
	cfg   Config
	now   func() time.Time
}

type room struct {
	code         string
	mode         api.RoomMode
	autoNames    bool
	isLocked     bool
	members      []*member
	nextNumber   uint32
	nextID       int
	lastActivity time.Time
}

type member struct {
	id             string
	token          string
	role           api.Role
	nickname       string
	number         uint32
	outbox         chan *api.ConnectResponse
	disconnectedAt time.Time
	windowStart    time.Time
	windowCount    int
}

// Session is the connection of one participant to its room.
type Session struct {
	hub    *Hub
	room   *room
	member *member
	outbox chan *api.ConnectResponse
	// Events delivers what the server sends to this participant. It closes when the connection ends.
	Events <-chan *api.ConnectResponse
}

// NewHub creates an empty hub. The clock is injected so tests can move time.
func NewHub(cfg Config, now func() time.Time) *Hub {
	return &Hub{
		rooms: make(map[string]*room),
		cfg:   cfg,
		now:   now,
	}
}

// Run sweeps expired rooms until the context ends.
func (h *Hub) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			h.Sweep()
		}
	}
}

// Create opens a room and returns its code and the token of its host.
func (h *Hub) Create(mode api.RoomMode, autoNames bool) (string, string, error) {
	if mode != api.RoomMode_ROOM_MODE_GROUP && mode != api.RoomMode_ROOM_MODE_TEACHER {
		return "", "", apperror.NewError("creating room failed: unknown mode").AddError(ErrInvalidMessage)
	}

	h.mutex.Lock()
	defer h.mutex.Unlock()

	if len(h.rooms) >= h.cfg.MaxRooms {
		return "", "", apperror.NewError("creating room failed: too many open rooms").AddError(ErrLimitReached)
	}
	code, err := h.newCode()
	if err != nil {
		return "", "", apperror.NewError("creating room code failed").AddError(err)
	}
	token, err := newToken()
	if err != nil {
		return "", "", apperror.NewError("creating host token failed").AddError(err)
	}

	now := h.now()
	r := &room{code: code, mode: mode, autoNames: autoNames, lastActivity: now}
	r.members = append(r.members, &member{
		id:             hostIDPrefix,
		token:          token,
		role:           api.Role_ROLE_HOST,
		disconnectedAt: now,
	})
	h.rooms[code] = r
	return code, token, nil
}

// Join enters a room. A request with a token resumes that participant,
// every other request creates a new player or board.
func (h *Hub) Join(req *api.JoinRequest) (*Session, error) {
	code := strings.ToUpper(strings.TrimSpace(req.GetCode()))

	h.mutex.Lock()
	defer h.mutex.Unlock()

	r, ok := h.rooms[code]
	if !ok {
		return nil, apperror.NewErrorf("joining room %s failed", code).AddError(ErrRoomNotFound)
	}

	var m *member
	if req.GetToken() != "" {
		m = r.byToken(req.GetToken())
		if m == nil || (req.GetRole() != api.Role_ROLE_UNSPECIFIED && req.GetRole() != m.role) {
			return nil, apperror.NewErrorf("resuming in room %s failed", code).AddError(ErrInvalidToken)
		}
		h.detach(m, CodeReplaced)
	} else {
		created, err := h.admit(r, req)
		if err != nil {
			return nil, apperror.NewErrorf("joining room %s failed", code).AddError(err)
		}
		m = created
	}

	m.outbox = make(chan *api.ConnectResponse, h.cfg.OutboxSize)
	r.lastActivity = h.now()
	session := &Session{hub: h, room: r, member: m, outbox: m.outbox, Events: m.outbox}

	h.enqueue(m, &api.ConnectResponse{Message: &api.ConnectResponse_Joined{Joined: &api.JoinedEvent{
		ParticipantId: m.id,
		Token:         m.token,
		Role:          m.role,
		Code:          r.code,
		Mode:          r.mode,
	}}})
	h.broadcastRoster(r)
	return session, nil
}

// Sweep closes rooms that expired and removes players that did not return.
func (h *Hub) Sweep() {
	h.mutex.Lock()
	defer h.mutex.Unlock()

	now := h.now()
	for code, r := range h.rooms {
		host := r.host()
		switch {
		case host.outbox == nil && now.Sub(host.disconnectedAt) > h.cfg.HostGrace:
			h.closeRoom(code, r, CodeHostLeft)
		case now.Sub(r.lastActivity) > h.cfg.RoomIdleTimeout:
			h.closeRoom(code, r, CodeExpired)
		default:
			h.dropLostMembers(r, now)
		}
	}
}

// Rooms returns the number of open rooms.
func (h *Hub) Rooms() int {
	h.mutex.Lock()
	defer h.mutex.Unlock()
	return len(h.rooms)
}

// Send relays a payload. The host sends to one participant or to everybody,
// a player sends to the host, a board cannot send.
func (s *Session) Send(req *api.SendRequest) error {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	if !s.live() {
		return apperror.NewError("sending payload failed").AddError(ErrRoomNotFound)
	}
	m := s.member
	if m.role == api.Role_ROLE_BOARD {
		return apperror.NewError("sending payload failed: boards only watch").AddError(ErrForbidden)
	}
	if len(req.GetPayload()) > s.hub.cfg.MaxPayloadBytes {
		return apperror.NewErrorf("sending payload of %d bytes failed", len(req.GetPayload())).AddError(ErrPayloadTooLarge)
	}
	if !s.hub.allow(m) {
		return apperror.NewError("sending payload failed").AddError(ErrRateLimited)
	}

	s.room.lastActivity = s.hub.now()
	event := &api.ConnectResponse{Message: &api.ConnectResponse_Relay{Relay: &api.RelayEvent{
		FromId:  m.id,
		Payload: req.GetPayload(),
	}}}

	dropped := false
	switch {
	case m.role == api.Role_ROLE_PLAYER:
		dropped = !s.hub.enqueue(s.room.host(), event)
	case req.GetTargetId() == "":
		for _, target := range s.room.members {
			if target.role != api.Role_ROLE_HOST && !s.hub.enqueue(target, event) {
				dropped = true
			}
		}
	default:
		target := s.room.byID(req.GetTargetId())
		if target == nil {
			return apperror.NewErrorf("sending payload to %s failed", req.GetTargetId()).AddError(ErrParticipantNotFound)
		}
		dropped = !s.hub.enqueue(target, event)
	}
	if dropped {
		s.hub.broadcastRoster(s.room)
	}
	return nil
}

// Kick removes a participant from the room. Host only.
func (s *Session) Kick(participantID string) error {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	err := s.requireHost()
	if err != nil {
		return err
	}
	target := s.room.byID(participantID)
	if target == nil || target.role == api.Role_ROLE_HOST {
		return apperror.NewErrorf("kicking participant %s failed", participantID).AddError(ErrParticipantNotFound)
	}
	s.hub.detach(target, CodeKicked)
	s.room.remove(target)
	s.hub.broadcastRoster(s.room)
	return nil
}

// Rename sets the nickname of a participant. Host only.
func (s *Session) Rename(participantID, nickname string) error {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	err := s.requireHost()
	if err != nil {
		return err
	}
	target := s.room.byID(participantID)
	if target == nil || target.role == api.Role_ROLE_HOST {
		return apperror.NewErrorf("renaming participant %s failed", participantID).AddError(ErrParticipantNotFound)
	}
	name, err := normalizeNickname(nickname, s.hub.cfg.NicknameMaxRunes)
	if err != nil {
		return apperror.NewErrorf("renaming participant %s failed", participantID).AddError(err)
	}
	if s.room.nameTaken(name, target) {
		return apperror.NewErrorf("renaming participant %s failed", participantID).AddError(ErrNicknameTaken)
	}
	target.nickname = name
	s.hub.broadcastRoster(s.room)
	return nil
}

// Lock opens or closes the room for new players. Host only.
func (s *Session) Lock(isLocked bool) error {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	err := s.requireHost()
	if err != nil {
		return err
	}
	s.room.isLocked = isLocked
	s.hub.broadcastRoster(s.room)
	return nil
}

// Close ends the room for everybody. Host only.
func (s *Session) Close() error {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	err := s.requireHost()
	if err != nil {
		return err
	}
	s.hub.closeRoom(s.room.code, s.room, CodeClosed)
	return nil
}

// Disconnect ends this connection. The participant may resume with its token.
func (s *Session) Disconnect() {
	s.hub.mutex.Lock()
	defer s.hub.mutex.Unlock()

	if s.member.outbox != s.outbox {
		return
	}
	s.hub.detach(s.member, "")
	if s.hub.rooms[s.room.code] == s.room {
		s.hub.broadcastRoster(s.room)
	}
}

func (s *Session) live() bool {
	return s.member.outbox == s.outbox && s.hub.rooms[s.room.code] == s.room
}

func (s *Session) requireHost() error {
	if !s.live() {
		return apperror.NewError("moderating room failed").AddError(ErrRoomNotFound)
	}
	if s.member.role != api.Role_ROLE_HOST {
		return apperror.NewError("moderating room failed: host only").AddError(ErrForbidden)
	}
	return nil
}

func (h *Hub) admit(r *room, req *api.JoinRequest) (*member, error) {
	switch req.GetRole() {
	case api.Role_ROLE_PLAYER:
		return h.admitPlayer(r, req.GetNickname())
	case api.Role_ROLE_BOARD:
		if r.count(api.Role_ROLE_BOARD) >= h.cfg.MaxBoards {
			return nil, ErrRoomFull
		}
		return r.add(api.Role_ROLE_BOARD, "", 0)
	case api.Role_ROLE_HOST:
		return nil, ErrForbidden
	default:
		return nil, ErrInvalidMessage
	}
}

func (h *Hub) admitPlayer(r *room, nickname string) (*member, error) {
	if r.isLocked {
		return nil, ErrRoomLocked
	}
	if r.count(api.Role_ROLE_PLAYER) >= h.cfg.MaxPlayers {
		return nil, ErrRoomFull
	}
	if r.autoNames {
		r.nextNumber++
		return r.add(api.Role_ROLE_PLAYER, "", r.nextNumber)
	}
	name, err := normalizeNickname(nickname, h.cfg.NicknameMaxRunes)
	if err != nil {
		return nil, err
	}
	if r.nameTaken(name, nil) {
		return nil, ErrNicknameTaken
	}
	r.nextNumber++
	return r.add(api.Role_ROLE_PLAYER, name, r.nextNumber)
}

// allow counts a message in the current second and tells whether it is within the limit.
func (h *Hub) allow(m *member) bool {
	limit := h.cfg.PlayerRate
	if m.role == api.Role_ROLE_HOST {
		limit = h.cfg.HostRate
	}
	now := h.now()
	if now.Sub(m.windowStart) >= rateWindow {
		m.windowStart = now
		m.windowCount = 0
	}
	m.windowCount++
	return m.windowCount <= limit
}

// enqueue hands an event to a participant without waiting. A client that
// does not keep up is disconnected and may resume. It returns false then.
func (h *Hub) enqueue(m *member, event *api.ConnectResponse) bool {
	if m.outbox == nil {
		return true
	}
	select {
	case m.outbox <- event:
		return true
	default:
		h.detach(m, "")
		return false
	}
}

// detach ends the connection of a participant and keeps the participant.
func (h *Hub) detach(m *member, code string) {
	if m.outbox == nil {
		return
	}
	if code != "" {
		select {
		case m.outbox <- &api.ConnectResponse{Message: &api.ConnectResponse_Closed{Closed: &api.ClosedEvent{Code: code}}}:
		default:
		}
	}
	close(m.outbox)
	m.outbox = nil
	m.disconnectedAt = h.now()
}

func (h *Hub) broadcastRoster(r *room) {
	for dirty := true; dirty; {
		dirty = false
		event := &api.ConnectResponse{Message: &api.ConnectResponse_Roster{Roster: r.roster()}}
		for _, m := range r.members {
			if m.outbox != nil && !h.enqueue(m, event) {
				dirty = true
			}
		}
	}
}

func (h *Hub) closeRoom(code string, r *room, reason string) {
	for _, m := range r.members {
		h.detach(m, reason)
	}
	delete(h.rooms, code)
}

func (h *Hub) dropLostMembers(r *room, now time.Time) {
	var lost []*member
	for _, m := range r.members {
		if m.role != api.Role_ROLE_HOST && m.outbox == nil && now.Sub(m.disconnectedAt) > h.cfg.MemberGrace {
			lost = append(lost, m)
		}
	}
	for _, m := range lost {
		r.remove(m)
	}
	if len(lost) > 0 {
		h.broadcastRoster(r)
	}
}

func (h *Hub) newCode() (string, error) {
	for attempt := 0; attempt < codeAttempts; attempt++ {
		raw := make([]byte, codeLength)
		_, err := rand.Read(raw)
		if err != nil {
			return "", err
		}
		code := make([]byte, codeLength)
		for i, b := range raw {
			code[i] = codeAlphabet[b&codeMask]
		}
		if _, taken := h.rooms[string(code)]; !taken {
			return string(code), nil
		}
	}
	return "", ErrLimitReached
}

func newToken() (string, error) {
	raw := make([]byte, tokenBytes)
	_, err := rand.Read(raw)
	if err != nil {
		return "", err
	}
	return hex.EncodeToString(raw), nil
}

func (r *room) host() *member { return r.members[0] }

func (r *room) byToken(token string) *member {
	for _, m := range r.members {
		if m.token == token {
			return m
		}
	}
	return nil
}

func (r *room) byID(id string) *member {
	for _, m := range r.members {
		if m.id == id {
			return m
		}
	}
	return nil
}

func (r *room) count(role api.Role) int {
	count := 0
	for _, m := range r.members {
		if m.role == role {
			count++
		}
	}
	return count
}

func (r *room) nameTaken(name string, except *member) bool {
	for _, m := range r.members {
		if m != except && m.nickname != "" && strings.EqualFold(m.nickname, name) {
			return true
		}
	}
	return false
}

func (r *room) add(role api.Role, nickname string, number uint32) (*member, error) {
	token, err := newToken()
	if err != nil {
		return nil, apperror.NewError("creating participant token failed").AddError(err)
	}
	r.nextID++
	m := &member{
		id:       participantIDKey + strconv.Itoa(r.nextID),
		token:    token,
		role:     role,
		nickname: nickname,
		number:   number,
	}
	r.members = append(r.members, m)
	return m, nil
}

func (r *room) remove(target *member) {
	kept := r.members[:0]
	for _, m := range r.members {
		if m != target {
			kept = append(kept, m)
		}
	}
	r.members = kept
}

func (r *room) roster() *api.RosterEvent {
	roster := &api.RosterEvent{IsLocked: r.isLocked}
	for _, m := range r.members {
		roster.Participants = append(roster.Participants, &api.Participant{
			Id:          m.id,
			Role:        m.role,
			Nickname:    m.nickname,
			Number:      m.number,
			IsConnected: m.outbox != nil,
		})
	}
	return roster
}
