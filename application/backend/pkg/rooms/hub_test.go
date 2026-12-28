package rooms

import (
	"errors"
	"testing"
	"time"

	api "github.com/valentin-kaiser/mingo/pkg/proto/api/v1"
)

const (
	testStart    = "2026-01-05T08:00:00Z"
	testNickname = "Mia"
)

type fakeClock struct {
	now time.Time
}

func newFakeClock(t *testing.T) *fakeClock {
	t.Helper()
	start, err := time.Parse(time.RFC3339, testStart)
	if err != nil {
		t.Fatalf("parsing start time failed: %v", err)
	}
	return &fakeClock{now: start}
}

func (c *fakeClock) Now() time.Time          { return c.now }
func (c *fakeClock) Advance(d time.Duration) { c.now = c.now.Add(d) }

func newTestHub(t *testing.T, mutate func(*Config)) (*Hub, *fakeClock) {
	t.Helper()
	cfg := DefaultConfig()
	if mutate != nil {
		mutate(&cfg)
	}
	clock := newFakeClock(t)
	return NewHub(cfg, clock.Now), clock
}

// openRoom creates a room and connects its host.
func openRoom(t *testing.T, hub *Hub, mode api.RoomMode, autoNames bool) (string, *Session) {
	t.Helper()
	code, token, err := hub.Create(mode, autoNames)
	if err != nil {
		t.Fatalf("Create() failed: %v", err)
	}
	host, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_HOST, Token: token})
	if err != nil {
		t.Fatalf("host Join() failed: %v", err)
	}
	return code, host
}

func joinPlayer(t *testing.T, hub *Hub, code, nickname string) *Session {
	t.Helper()
	player, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: nickname})
	if err != nil {
		t.Fatalf("player Join(%q) failed: %v", nickname, err)
	}
	return player
}

// drain returns everything waiting in the events of a session.
func drain(session *Session) []*api.ConnectResponse {
	var events []*api.ConnectResponse
	for {
		select {
		case event, ok := <-session.Events:
			if !ok {
				return events
			}
			events = append(events, event)
		default:
			return events
		}
	}
}

func lastRoster(t *testing.T, events []*api.ConnectResponse) *api.RosterEvent {
	t.Helper()
	for i := len(events) - 1; i >= 0; i-- {
		if roster := events[i].GetRoster(); roster != nil {
			return roster
		}
	}
	t.Fatalf("no roster in %d events", len(events))
	return nil
}

func relays(events []*api.ConnectResponse) []*api.RelayEvent {
	var found []*api.RelayEvent
	for _, event := range events {
		if relay := event.GetRelay(); relay != nil {
			found = append(found, relay)
		}
	}
	return found
}

func isClosed(session *Session) (string, bool) {
	for _, event := range drain(session) {
		if closed := event.GetClosed(); closed != nil {
			return closed.GetCode(), true
		}
	}
	return "", false
}

func TestCreate(t *testing.T) {
	tests := []struct {
		name    string
		mode    api.RoomMode
		wantErr error
	}{
		{name: "group room", mode: api.RoomMode_ROOM_MODE_GROUP},
		{name: "teacher room", mode: api.RoomMode_ROOM_MODE_TEACHER},
		{name: "unspecified mode", mode: api.RoomMode_ROOM_MODE_UNSPECIFIED, wantErr: ErrInvalidMessage},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			hub, _ := newTestHub(t, nil)
			code, token, err := hub.Create(tt.mode, false)
			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Create() error = %v, want %v", err, tt.wantErr)
			}
			if tt.wantErr != nil {
				return
			}
			if len(code) != codeLength || token == "" {
				t.Fatalf("Create() = %q, %q, want a code of %d symbols and a token", code, token, codeLength)
			}
		})
	}
}

func TestCreateCodesUseTheReadableAlphabet(t *testing.T) {
	hub, _ := newTestHub(t, func(c *Config) { c.MaxRooms = 200 })
	for i := 0; i < 200; i++ {
		code, _, err := hub.Create(api.RoomMode_ROOM_MODE_GROUP, false)
		if err != nil {
			t.Fatalf("Create() failed: %v", err)
		}
		for _, symbol := range code {
			if !containsRune(codeAlphabet, symbol) {
				t.Fatalf("code %q contains %q outside the alphabet", code, symbol)
			}
		}
	}
	if hub.Rooms() != 200 {
		t.Fatalf("Rooms() = %d, want 200", hub.Rooms())
	}
}

func containsRune(set string, r rune) bool {
	for _, candidate := range set {
		if candidate == r {
			return true
		}
	}
	return false
}

func TestCreateStopsAtTheRoomLimit(t *testing.T) {
	hub, _ := newTestHub(t, func(c *Config) { c.MaxRooms = 1 })
	_, _, err := hub.Create(api.RoomMode_ROOM_MODE_GROUP, false)
	if err != nil {
		t.Fatalf("first Create() failed: %v", err)
	}
	_, _, err = hub.Create(api.RoomMode_ROOM_MODE_GROUP, false)
	if !errors.Is(err, ErrLimitReached) {
		t.Fatalf("second Create() error = %v, want %v", err, ErrLimitReached)
	}
}

func TestJoin(t *testing.T) {
	tests := []struct {
		name    string
		join    func(code string) *api.JoinRequest
		prepare func(t *testing.T, hub *Hub, code string, host *Session)
		wantErr error
	}{
		{
			name: "player",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: testNickname}
			},
		},
		{
			name: "code in lower case with spaces",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: " " + lower(code) + " ", Role: api.Role_ROLE_PLAYER, Nickname: testNickname}
			},
		},
		{
			name: "board",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_BOARD}
			},
		},
		{
			name: "unknown room",
			join: func(string) *api.JoinRequest {
				return &api.JoinRequest{Code: "AAAAAA", Role: api.Role_ROLE_PLAYER, Nickname: testNickname}
			},
			wantErr: ErrRoomNotFound,
		},
		{
			name: "host without token",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_HOST}
			},
			wantErr: ErrForbidden,
		},
		{
			name: "unspecified role",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Nickname: testNickname}
			},
			wantErr: ErrInvalidMessage,
		},
		{
			name: "wrong token",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Token: "wrong"}
			},
			wantErr: ErrInvalidToken,
		},
		{
			name: "empty nickname",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "   "}
			},
			wantErr: ErrNicknameInvalid,
		},
		{
			name: "nickname with markup",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "<b>Mia</b>"}
			},
			wantErr: ErrNicknameInvalid,
		},
		{
			name: "nickname too long",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "ABCDEFGHIJKLMNOPQ"}
			},
			wantErr: ErrNicknameInvalid,
		},
		{
			name: "nickname taken ignoring case",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "mIA"}
			},
			prepare: func(t *testing.T, hub *Hub, code string, _ *Session) { joinPlayer(t, hub, code, testNickname) },
			wantErr: ErrNicknameTaken,
		},
		{
			name: "locked room",
			join: func(code string) *api.JoinRequest {
				return &api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: testNickname}
			},
			prepare: func(t *testing.T, _ *Hub, _ string, host *Session) {
				if err := host.Lock(true); err != nil {
					t.Fatalf("Lock() failed: %v", err)
				}
			},
			wantErr: ErrRoomLocked,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			hub, _ := newTestHub(t, nil)
			code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, false)
			if tt.prepare != nil {
				tt.prepare(t, hub, code, host)
			}
			_, err := hub.Join(tt.join(code))
			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Join() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

func lower(s string) string {
	out := []byte(s)
	for i, b := range out {
		if b >= 'A' && b <= 'Z' {
			out[i] = b + 'a' - 'A'
		}
	}
	return string(out)
}

func TestJoinStopsAtTheRoomLimits(t *testing.T) {
	hub, _ := newTestHub(t, func(c *Config) {
		c.MaxPlayers = 2
		c.MaxBoards = 1
	})
	code, _ := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	joinPlayer(t, hub, code, "One")
	joinPlayer(t, hub, code, "Two")

	_, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "Three"})
	if !errors.Is(err, ErrRoomFull) {
		t.Fatalf("third player error = %v, want %v", err, ErrRoomFull)
	}

	_, err = hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_BOARD})
	if err != nil {
		t.Fatalf("first board failed: %v", err)
	}
	_, err = hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_BOARD})
	if !errors.Is(err, ErrRoomFull) {
		t.Fatalf("second board error = %v, want %v", err, ErrRoomFull)
	}
}

func TestJoinWithAutoNamesNumbersPlayers(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, true)
	joinPlayer(t, hub, code, "ignored")
	joinPlayer(t, hub, code, "ignored too")

	players := lastRoster(t, drain(host)).GetParticipants()[1:]
	if len(players) != 2 {
		t.Fatalf("got %d players, want 2", len(players))
	}
	for i, player := range players {
		if player.GetNickname() != "" || player.GetNumber() != uint32(i+1) {
			t.Fatalf("player %d = %q number %d, want an empty nickname and number %d", i, player.GetNickname(), player.GetNumber(), i+1)
		}
	}
}

func TestJoinAnnouncesTheNewcomerToEveryone(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	drain(host)

	player := joinPlayer(t, hub, code, testNickname)

	joined := drain(player)[0].GetJoined()
	if joined == nil || joined.GetRole() != api.Role_ROLE_PLAYER || joined.GetToken() == "" || joined.GetCode() != code {
		t.Fatalf("first event of the player = %v, want a joined event with role, token and code", joined)
	}
	roster := lastRoster(t, drain(host))
	if len(roster.GetParticipants()) != 2 || roster.GetParticipants()[1].GetNickname() != testNickname {
		t.Fatalf("roster of the host = %v, want the host and %s", roster.GetParticipants(), testNickname)
	}
}

func TestSendRoutesByRole(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, false)
	alice := joinPlayer(t, hub, code, "Alice")
	bob := joinPlayer(t, hub, code, "Bob")
	board, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_BOARD})
	if err != nil {
		t.Fatalf("board Join() failed: %v", err)
	}
	for _, session := range []*Session{host, alice, bob, board} {
		drain(session)
	}
	payload := []byte("answer")

	t.Run("player reaches only the host", func(t *testing.T) {
		err := alice.Send(&api.SendRequest{TargetId: bob.member.id, Payload: payload})
		if err != nil {
			t.Fatalf("Send() failed: %v", err)
		}
		got := relays(drain(host))
		if len(got) != 1 || got[0].GetFromId() != alice.member.id || string(got[0].GetPayload()) != string(payload) {
			t.Fatalf("host received %v, want one payload from Alice", got)
		}
		for name, other := range map[string]*Session{"Bob": bob, "board": board} {
			if got := relays(drain(other)); len(got) != 0 {
				t.Fatalf("%s received %v, want nothing", name, got)
			}
		}
	})

	t.Run("host broadcast reaches players and boards", func(t *testing.T) {
		err := host.Send(&api.SendRequest{Payload: payload})
		if err != nil {
			t.Fatalf("Send() failed: %v", err)
		}
		for name, other := range map[string]*Session{"Alice": alice, "Bob": bob, "board": board} {
			got := relays(drain(other))
			if len(got) != 1 || got[0].GetFromId() != host.member.id {
				t.Fatalf("%s received %v, want one payload from the host", name, got)
			}
		}
		if got := relays(drain(host)); len(got) != 0 {
			t.Fatalf("host received its own broadcast: %v", got)
		}
	})

	t.Run("host reaches one participant", func(t *testing.T) {
		err := host.Send(&api.SendRequest{TargetId: bob.member.id, Payload: payload})
		if err != nil {
			t.Fatalf("Send() failed: %v", err)
		}
		if got := relays(drain(bob)); len(got) != 1 {
			t.Fatalf("Bob received %v, want one payload", got)
		}
		if got := relays(drain(alice)); len(got) != 0 {
			t.Fatalf("Alice received %v, want nothing", got)
		}
	})

	t.Run("host cannot reach an unknown participant", func(t *testing.T) {
		err := host.Send(&api.SendRequest{TargetId: "nobody", Payload: payload})
		if !errors.Is(err, ErrParticipantNotFound) {
			t.Fatalf("Send() error = %v, want %v", err, ErrParticipantNotFound)
		}
	})

	t.Run("board cannot send", func(t *testing.T) {
		err := board.Send(&api.SendRequest{Payload: payload})
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("Send() error = %v, want %v", err, ErrForbidden)
		}
	})
}

func TestSendLimits(t *testing.T) {
	hub, clock := newTestHub(t, func(c *Config) {
		c.MaxPayloadBytes = 4
		c.PlayerRate = 2
	})
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	player := joinPlayer(t, hub, code, testNickname)

	err := player.Send(&api.SendRequest{Payload: []byte("12345")})
	if !errors.Is(err, ErrPayloadTooLarge) {
		t.Fatalf("oversized Send() error = %v, want %v", err, ErrPayloadTooLarge)
	}

	for i := 0; i < 2; i++ {
		err = player.Send(&api.SendRequest{Payload: []byte("ok")})
		if err != nil {
			t.Fatalf("Send() %d within the rate failed: %v", i, err)
		}
	}
	err = player.Send(&api.SendRequest{Payload: []byte("ok")})
	if !errors.Is(err, ErrRateLimited) {
		t.Fatalf("Send() over the rate error = %v, want %v", err, ErrRateLimited)
	}

	clock.Advance(rateWindow)
	err = player.Send(&api.SendRequest{Payload: []byte("ok")})
	if err != nil {
		t.Fatalf("Send() in the next second failed: %v", err)
	}
	if got := len(relays(drain(host))); got != 3 {
		t.Fatalf("host received %d payloads, want 3", got)
	}
}

func TestModerationIsForTheHostOnly(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, _ := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	player := joinPlayer(t, hub, code, testNickname)

	tests := []struct {
		name string
		call func() error
	}{
		{name: "kick", call: func() error { return player.Kick("h") }},
		{name: "rename", call: func() error { return player.Rename("h", "Boss") }},
		{name: "lock", call: func() error { return player.Lock(true) }},
		{name: "close", call: player.Close},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.call(); !errors.Is(err, ErrForbidden) {
				t.Fatalf("%s error = %v, want %v", tt.name, err, ErrForbidden)
			}
		})
	}
}

func TestKick(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, false)
	player := joinPlayer(t, hub, code, testNickname)
	token := drain(player)[0].GetJoined().GetToken()

	if err := host.Kick(host.member.id); !errors.Is(err, ErrParticipantNotFound) {
		t.Fatalf("kicking the host error = %v, want %v", err, ErrParticipantNotFound)
	}
	if err := host.Kick(player.member.id); err != nil {
		t.Fatalf("Kick() failed: %v", err)
	}

	if closed, ok := isClosed(player); !ok || closed != CodeKicked {
		t.Fatalf("player closed = %q %v, want %q", closed, ok, CodeKicked)
	}
	if roster := lastRoster(t, drain(host)); len(roster.GetParticipants()) != 1 {
		t.Fatalf("roster after the kick = %v, want only the host", roster.GetParticipants())
	}
	_, err := hub.Join(&api.JoinRequest{Code: code, Token: token})
	if !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("resuming a kicked player error = %v, want %v", err, ErrInvalidToken)
	}
}

func TestRename(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, false)
	player := joinPlayer(t, hub, code, testNickname)
	joinPlayer(t, hub, code, "Noah")

	tests := []struct {
		name     string
		nickname string
		wantErr  error
	}{
		{name: "new name", nickname: "Lea"},
		{name: "taken name", nickname: "Noah", wantErr: ErrNicknameTaken},
		{name: "invalid name", nickname: "", wantErr: ErrNicknameInvalid},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := host.Rename(player.member.id, tt.nickname)
			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Rename(%q) error = %v, want %v", tt.nickname, err, tt.wantErr)
			}
		})
	}
	if got := lastRoster(t, drain(player)).GetParticipants()[1].GetNickname(); got != "Lea" {
		t.Fatalf("nickname after renaming = %q, want Lea", got)
	}
}

func TestLockKeepsResumingPossible(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_TEACHER, false)
	player := joinPlayer(t, hub, code, testNickname)
	token := drain(player)[0].GetJoined().GetToken()
	player.Disconnect()

	if err := host.Lock(true); err != nil {
		t.Fatalf("Lock() failed: %v", err)
	}
	resumed, err := hub.Join(&api.JoinRequest{Code: code, Token: token})
	if err != nil {
		t.Fatalf("resuming in a locked room failed: %v", err)
	}
	if joined := drain(resumed)[0].GetJoined(); joined.GetParticipantId() != player.member.id {
		t.Fatalf("resumed as %q, want %q", joined.GetParticipantId(), player.member.id)
	}
}

func TestResumeReplacesTheOldConnection(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	player := joinPlayer(t, hub, code, testNickname)
	token := drain(player)[0].GetJoined().GetToken()

	resumed, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Token: token})
	if err != nil {
		t.Fatalf("resuming failed: %v", err)
	}

	if closed, ok := isClosed(player); !ok || closed != CodeReplaced {
		t.Fatalf("old connection closed = %q %v, want %q", closed, ok, CodeReplaced)
	}
	player.Disconnect()
	if err := resumed.Send(&api.SendRequest{Payload: []byte("hi")}); err != nil {
		t.Fatalf("Send() on the new connection failed: %v", err)
	}
	if got := len(relays(drain(host))); got != 1 {
		t.Fatalf("host received %d payloads, want 1", got)
	}
}

func TestHostCloseEndsTheRoom(t *testing.T) {
	hub, _ := newTestHub(t, nil)
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	player := joinPlayer(t, hub, code, testNickname)

	if err := host.Close(); err != nil {
		t.Fatalf("Close() failed: %v", err)
	}

	if closed, ok := isClosed(player); !ok || closed != CodeClosed {
		t.Fatalf("player closed = %q %v, want %q", closed, ok, CodeClosed)
	}
	if hub.Rooms() != 0 {
		t.Fatalf("Rooms() = %d, want 0", hub.Rooms())
	}
	_, err := hub.Join(&api.JoinRequest{Code: code, Role: api.Role_ROLE_PLAYER, Nickname: "Late"})
	if !errors.Is(err, ErrRoomNotFound) {
		t.Fatalf("joining a closed room error = %v, want %v", err, ErrRoomNotFound)
	}
}

func TestSweep(t *testing.T) {
	t.Run("room without its host expires after the grace", func(t *testing.T) {
		hub, clock := newTestHub(t, nil)
		code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
		player := joinPlayer(t, hub, code, testNickname)
		host.Disconnect()

		clock.Advance(hub.cfg.HostGrace)
		hub.Sweep()
		if hub.Rooms() != 1 {
			t.Fatal("room closed within the grace of the host")
		}

		clock.Advance(time.Second)
		hub.Sweep()
		if hub.Rooms() != 0 {
			t.Fatal("room still open after the grace of the host")
		}
		if closed, ok := isClosed(player); !ok || closed != CodeHostLeft {
			t.Fatalf("player closed = %q %v, want %q", closed, ok, CodeHostLeft)
		}
	})

	t.Run("room nobody created a host connection for expires", func(t *testing.T) {
		hub, clock := newTestHub(t, nil)
		if _, _, err := hub.Create(api.RoomMode_ROOM_MODE_GROUP, false); err != nil {
			t.Fatalf("Create() failed: %v", err)
		}
		clock.Advance(hub.cfg.HostGrace + time.Second)
		hub.Sweep()
		if hub.Rooms() != 0 {
			t.Fatal("abandoned room still open")
		}
	})

	t.Run("idle room expires", func(t *testing.T) {
		hub, clock := newTestHub(t, nil)
		code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
		player := joinPlayer(t, hub, code, testNickname)

		clock.Advance(hub.cfg.RoomIdleTimeout - time.Minute)
		if err := player.Send(&api.SendRequest{Payload: []byte("alive")}); err != nil {
			t.Fatalf("Send() failed: %v", err)
		}
		clock.Advance(2 * time.Minute)
		hub.Sweep()
		if hub.Rooms() != 1 {
			t.Fatal("room with recent activity closed")
		}

		clock.Advance(hub.cfg.RoomIdleTimeout)
		hub.Sweep()
		if hub.Rooms() != 0 {
			t.Fatal("idle room still open")
		}
		if closed, ok := isClosed(host); !ok || closed != CodeExpired {
			t.Fatalf("host closed = %q %v, want %q", closed, ok, CodeExpired)
		}
	})

	t.Run("player that does not return is removed", func(t *testing.T) {
		hub, clock := newTestHub(t, nil)
		code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
		player := joinPlayer(t, hub, code, testNickname)
		player.Disconnect()
		if roster := lastRoster(t, drain(host)); roster.GetParticipants()[1].GetIsConnected() {
			t.Fatal("disconnected player still shown as connected")
		}

		clock.Advance(hub.cfg.MemberGrace + time.Second)
		hub.Sweep()
		if roster := lastRoster(t, drain(host)); len(roster.GetParticipants()) != 1 {
			t.Fatalf("roster = %v, want only the host", roster.GetParticipants())
		}
	})
}

func TestSlowClientIsDisconnectedAndMayResume(t *testing.T) {
	hub, _ := newTestHub(t, func(c *Config) { c.OutboxSize = 3 })
	code, host := openRoom(t, hub, api.RoomMode_ROOM_MODE_GROUP, false)
	slow := joinPlayer(t, hub, code, testNickname)
	token := drain(slow)[0].GetJoined().GetToken()
	drain(host)

	for i := 0; i < 5; i++ {
		if err := host.Send(&api.SendRequest{Payload: []byte("tick")}); err != nil {
			t.Fatalf("Send() failed: %v", err)
		}
	}

	if _, ok := isClosed(slow); ok {
		t.Fatal("a dropped client got a closed event, there was no room for it")
	}
	if roster := lastRoster(t, drain(host)); roster.GetParticipants()[1].GetIsConnected() {
		t.Fatal("slow client still shown as connected")
	}
	if _, err := hub.Join(&api.JoinRequest{Code: code, Token: token}); err != nil {
		t.Fatalf("resuming after being dropped failed: %v", err)
	}
}

func TestErrorCode(t *testing.T) {
	tests := []struct {
		name string
		err  error
		want string
	}{
		{name: "sentinel", err: ErrRoomFull, want: "room.full"},
		{name: "wrapped", err: errors.Join(errors.New("context"), ErrRoomLocked), want: "room.locked"},
		{name: "unknown", err: errors.New("boom"), want: codeInternal},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ErrorCode(tt.err); got != tt.want {
				t.Fatalf("ErrorCode() = %q, want %q", got, tt.want)
			}
		})
	}
}
