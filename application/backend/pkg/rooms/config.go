package rooms

import "time"

const (
	defaultMaxRooms          = 500
	defaultMaxPlayers        = 60
	defaultMaxBoards         = 4
	defaultMaxPayloadBytes   = 64 * 1024
	defaultPlayerRate        = 20
	defaultHostRate          = 80
	defaultNicknameMaxRunes  = 16
	defaultOutboxSize        = 256
	defaultRoomIdleTimeout   = 2 * time.Hour
	defaultHostGrace         = 2 * time.Minute
	defaultMemberGrace       = 5 * time.Minute
	defaultSweepInterval     = 15 * time.Second
	defaultJoinTimeout       = 10 * time.Second
	defaultCreateRatePerHour = 60
)

// Config holds the limits of a hub. All of them protect the server from a
// room that grows without bound.
type Config struct {
	// MaxRooms is the number of open rooms.
	MaxRooms int
	// MaxPlayers is the number of players in one room.
	MaxPlayers int
	// MaxBoards is the number of boards in one room.
	MaxBoards int
	// MaxPayloadBytes is the size of one relayed payload.
	MaxPayloadBytes int
	// PlayerRate is the number of messages a player may send per second.
	PlayerRate int
	// HostRate is the number of messages a host may send per second.
	HostRate int
	// NicknameMaxRunes is the length of a nickname.
	NicknameMaxRunes int
	// OutboxSize is how many events wait for a slow client before it is dropped.
	OutboxSize int
	// RoomIdleTimeout closes a room nobody has sent to for this long.
	RoomIdleTimeout time.Duration
	// HostGrace is how long a room survives without its host.
	HostGrace time.Duration
	// MemberGrace is how long a lost player may resume.
	MemberGrace time.Duration
}

// DefaultConfig returns limits for a classroom.
func DefaultConfig() Config {
	return Config{
		MaxRooms:         defaultMaxRooms,
		MaxPlayers:       defaultMaxPlayers,
		MaxBoards:        defaultMaxBoards,
		MaxPayloadBytes:  defaultMaxPayloadBytes,
		PlayerRate:       defaultPlayerRate,
		HostRate:         defaultHostRate,
		NicknameMaxRunes: defaultNicknameMaxRunes,
		OutboxSize:       defaultOutboxSize,
		RoomIdleTimeout:  defaultRoomIdleTimeout,
		HostGrace:        defaultHostGrace,
		MemberGrace:      defaultMemberGrace,
	}
}

// SweepInterval is how often Run looks for expired rooms.
const SweepInterval = defaultSweepInterval

// JoinTimeout is how long a connection may stay silent before its join.
const JoinTimeout = defaultJoinTimeout

// CreateRatePerHour is the number of rooms one address may open per hour.
const CreateRatePerHour = defaultCreateRatePerHour
