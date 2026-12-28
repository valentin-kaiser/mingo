package rooms

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/valentin-kaiser/go-core/web/jrpc"
	api "github.com/valentin-kaiser/mingo/pkg/proto/api/v1"
)

const (
	rpcRoute       = "/rpc/{service}/{method}"
	rpcBase        = "/rpc"
	testJoinWait   = 5 * time.Second
	testEventWait  = 5 * time.Second
	foreignOrigin  = "https://evil.example"
	extraOrigin    = "https://dev.example"
	pingNickname   = "Mia"
	pingPayloadTxt = "ping"
)

// newTestServer serves the Rooms service on a local test server.
func newTestServer(t *testing.T, extraOrigins []string) (*api.RoomsClient, string) {
	t.Helper()
	jrpc.SetUpgrader(websocket.Upgrader{CheckOrigin: OriginChecker(extraOrigins)})
	hub, _ := newTestHub(t, nil)
	service := jrpc.Register(NewService(hub, testJoinWait))

	mux := http.NewServeMux()
	mux.HandleFunc(rpcRoute, service.HandlerFunc)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client, err := api.NewRoomsClient(server.URL + rpcBase)
	if err != nil {
		t.Fatalf("creating client failed: %v", err)
	}
	return client, server.URL
}

// connection is one client of the stream with its channels.
type connection struct {
	in     chan *api.ConnectRequest
	out    chan *api.ConnectResponse
	cancel context.CancelFunc
}

func connect(t *testing.T, client *api.RoomsClient) *connection {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	c := &connection{
		in:     make(chan *api.ConnectRequest, 8),
		out:    make(chan *api.ConnectResponse, 64),
		cancel: cancel,
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		// The stream ends with an error when the test cancels it.
		_ = client.Connect(ctx, c.in, c.out)
	}()
	t.Cleanup(func() {
		close(c.in)
		cancel()
		select {
		case <-done:
		case <-time.After(testEventWait):
			t.Error("closing the stream timed out")
		}
	})
	return c
}

func (c *connection) join(join *api.JoinRequest) {
	c.in <- &api.ConnectRequest{Message: &api.ConnectRequest_Join{Join: join}}
}

func (c *connection) send(payload string) {
	c.in <- &api.ConnectRequest{Message: &api.ConnectRequest_Send{Send: &api.SendRequest{Payload: []byte(payload)}}}
}

// next waits for the next event that matches.
func (c *connection) next(t *testing.T, match func(*api.ConnectResponse) bool) *api.ConnectResponse {
	t.Helper()
	timeout := time.After(testEventWait)
	for {
		select {
		case event := <-c.out:
			if match(event) {
				return event
			}
		case <-timeout:
			t.Fatal("waiting for an event timed out")
		}
	}
}

func TestServiceRelaysBetweenHostAndPlayer(t *testing.T) {
	client, _ := newTestServer(t, nil)
	created, err := client.Create(context.Background(), &api.CreateRoomRequest{Mode: api.RoomMode_ROOM_MODE_TEACHER})
	if err != nil {
		t.Fatalf("Create() failed: %v", err)
	}

	host := connect(t, client)
	host.join(&api.JoinRequest{Code: created.GetCode(), Role: api.Role_ROLE_HOST, Token: created.GetHostToken()})
	host.next(t, func(e *api.ConnectResponse) bool { return e.GetJoined() != nil })

	player := connect(t, client)
	player.join(&api.JoinRequest{Code: created.GetCode(), Role: api.Role_ROLE_PLAYER, Nickname: pingNickname})
	player.next(t, func(e *api.ConnectResponse) bool { return e.GetJoined() != nil })
	host.next(t, func(e *api.ConnectResponse) bool { return len(e.GetRoster().GetParticipants()) == 2 })

	player.send(pingPayloadTxt)
	got := host.next(t, func(e *api.ConnectResponse) bool { return e.GetRelay() != nil }).GetRelay()
	if string(got.GetPayload()) != pingPayloadTxt {
		t.Fatalf("host received %q, want %q", got.GetPayload(), pingPayloadTxt)
	}
}

func TestServiceReportsAJoinError(t *testing.T) {
	client, _ := newTestServer(t, nil)
	c := connect(t, client)
	c.join(&api.JoinRequest{Code: "AAAAAA", Role: api.Role_ROLE_PLAYER, Nickname: pingNickname})

	got := c.next(t, func(e *api.ConnectResponse) bool { return e.GetError() != nil }).GetError()
	if got.GetCode() != ErrRoomNotFound.Error() {
		t.Fatalf("error code = %q, want %q", got.GetCode(), ErrRoomNotFound.Error())
	}
}

func TestServiceRequiresAJoinFirst(t *testing.T) {
	client, _ := newTestServer(t, nil)
	c := connect(t, client)
	c.send(pingPayloadTxt)

	got := c.next(t, func(e *api.ConnectResponse) bool { return e.GetError() != nil }).GetError()
	if got.GetCode() != ErrInvalidMessage.Error() {
		t.Fatalf("error code = %q, want %q", got.GetCode(), ErrInvalidMessage.Error())
	}
}

func TestServiceRefusesAForeignOriginOnUpgrade(t *testing.T) {
	_, serverURL := newTestServer(t, nil)
	wsURL := "ws" + strings.TrimPrefix(serverURL, "http") + rpcBase + "/Rooms/Connect"

	tests := []struct {
		name    string
		origin  string
		wantErr bool
	}{
		{name: "foreign origin", origin: foreignOrigin, wantErr: true},
		{name: "serving host", origin: serverURL},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			header := http.Header{"Origin": []string{tt.origin}}
			conn, resp, err := websocket.DefaultDialer.Dial(wsURL, header)
			if resp != nil {
				defer func() {
					if err := resp.Body.Close(); err != nil {
						t.Errorf("closing response body failed: %v", err)
					}
				}()
			}
			if (err != nil) != tt.wantErr {
				t.Fatalf("Dial() error = %v, wantErr %v", err, tt.wantErr)
			}
			if conn != nil {
				if err := conn.Close(); err != nil {
					t.Fatalf("closing connection failed: %v", err)
				}
			}
		})
	}
}

func TestOriginChecker(t *testing.T) {
	check := OriginChecker([]string{extraOrigin})
	tests := []struct {
		name   string
		origin string
		want   bool
	}{
		{name: "no origin", origin: "", want: true},
		{name: "extra origin", origin: extraOrigin, want: true},
		{name: "serving host in other case", origin: "https://CLASSROOM.example", want: true},
		{name: "foreign origin", origin: foreignOrigin, want: false},
		{name: "malformed origin", origin: "://", want: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "http://classroom.example/rpc/Rooms/Connect", nil)
			if tt.origin != "" {
				req.Header.Set("Origin", tt.origin)
			}
			if got := check(req); got != tt.want {
				t.Fatalf("check(%q) = %v, want %v", tt.origin, got, tt.want)
			}
		})
	}
}
