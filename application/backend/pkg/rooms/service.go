package rooms

import (
	"context"
	"time"

	"github.com/valentin-kaiser/go-core/apperror"
	api "github.com/valentin-kaiser/mingo/pkg/proto/api/v1"
)

// Service serves the Rooms RPC service on top of a hub.
type Service struct {
	api.UnimplementedRoomsServer
	hub         *Hub
	joinTimeout time.Duration
}

// NewService creates the RPC service. A client that sends no join within
// joinTimeout is disconnected.
func NewService(hub *Hub, joinTimeout time.Duration) *Service {
	return &Service{hub: hub, joinTimeout: joinTimeout}
}

// Create opens a room.
func (s *Service) Create(_ context.Context, req *api.CreateRoomRequest) (*api.CreateRoomResponse, error) {
	code, token, err := s.hub.Create(req.GetMode(), req.GetAutoNames())
	if err != nil {
		return nil, apperror.NewError("creating room failed").AddError(err)
	}
	return &api.CreateRoomResponse{Code: code, HostToken: token}, nil
}

// Connect joins a room and relays messages until the client leaves.
func (s *Service) Connect(ctx context.Context, in <-chan *api.ConnectRequest, out chan<- *api.ConnectResponse) error {
	session, ok := s.join(ctx, in, out)
	if !ok {
		return nil
	}
	defer session.Disconnect()

	for {
		select {
		case <-ctx.Done():
			return nil
		case req, open := <-in:
			if !open {
				return nil
			}
			err := dispatch(session, req)
			if err != nil {
				if !emit(ctx, out, errorResponse(err)) {
					return nil
				}
			}
		case event, open := <-session.Events:
			if !open {
				return nil
			}
			if !emit(ctx, out, event) {
				return nil
			}
		}
	}
}

func (s *Service) join(ctx context.Context, in <-chan *api.ConnectRequest, out chan<- *api.ConnectResponse) (*Session, bool) {
	timer := time.NewTimer(s.joinTimeout)
	defer timer.Stop()

	select {
	case <-ctx.Done():
		return nil, false
	case <-timer.C:
		emit(ctx, out, errorResponse(ErrInvalidMessage))
		return nil, false
	case req, open := <-in:
		if !open {
			return nil, false
		}
		join := req.GetJoin()
		if join == nil {
			emit(ctx, out, errorResponse(ErrInvalidMessage))
			return nil, false
		}
		session, err := s.hub.Join(join)
		if err != nil {
			emit(ctx, out, errorResponse(err))
			return nil, false
		}
		return session, true
	}
}

func dispatch(session *Session, req *api.ConnectRequest) error {
	switch {
	case req.GetSend() != nil:
		return session.Send(req.GetSend())
	case req.GetKick() != nil:
		return session.Kick(req.GetKick().GetParticipantId())
	case req.GetRename() != nil:
		return session.Rename(req.GetRename().GetParticipantId(), req.GetRename().GetNickname())
	case req.GetLock() != nil:
		return session.Lock(req.GetLock().GetIsLocked())
	case req.GetClose() != nil:
		return session.Close()
	default:
		return apperror.NewError("handling message failed: unknown or repeated join").AddError(ErrInvalidMessage)
	}
}

func errorResponse(err error) *api.ConnectResponse {
	return &api.ConnectResponse{Message: &api.ConnectResponse_Error{Error: &api.ErrorEvent{Code: ErrorCode(err)}}}
}

func emit(ctx context.Context, out chan<- *api.ConnectResponse, event *api.ConnectResponse) bool {
	select {
	case out <- event:
		return true
	case <-ctx.Done():
		return false
	}
}
