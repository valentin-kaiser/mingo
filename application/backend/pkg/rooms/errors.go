package rooms

import "errors"

// Error codes are stable strings the frontend translates. The server never
// sends texts for people.
var (
	ErrRoomNotFound        = errors.New("room.not-found")
	ErrRoomFull            = errors.New("room.full")
	ErrRoomLocked          = errors.New("room.locked")
	ErrLimitReached        = errors.New("room.limit-reached")
	ErrNicknameInvalid     = errors.New("room.nickname-invalid")
	ErrNicknameTaken       = errors.New("room.nickname-taken")
	ErrForbidden           = errors.New("room.forbidden")
	ErrPayloadTooLarge     = errors.New("room.payload-too-large")
	ErrRateLimited         = errors.New("room.rate-limited")
	ErrParticipantNotFound = errors.New("room.participant-not-found")
	ErrInvalidMessage      = errors.New("room.invalid-message")
	ErrInvalidToken        = errors.New("room.invalid-token")
)

// Codes sent in a closed event.
const (
	CodeClosed   = "room.closed"
	CodeKicked   = "room.kicked"
	CodeReplaced = "room.replaced"
	CodeHostLeft = "room.host-left"
	CodeExpired  = "room.expired"
)

var errorCodes = []error{
	ErrRoomNotFound,
	ErrRoomFull,
	ErrRoomLocked,
	ErrLimitReached,
	ErrNicknameInvalid,
	ErrNicknameTaken,
	ErrForbidden,
	ErrPayloadTooLarge,
	ErrRateLimited,
	ErrParticipantNotFound,
	ErrInvalidMessage,
	ErrInvalidToken,
}

const codeInternal = "room.internal"

// ErrorCode returns the code of the first known error in the chain.
func ErrorCode(err error) string {
	for _, known := range errorCodes {
		if errors.Is(err, known) {
			return known.Error()
		}
	}
	return codeInternal
}
