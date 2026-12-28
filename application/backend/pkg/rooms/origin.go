package rooms

import (
	"net/http"
	"net/url"
	"strings"
)

// OriginChecker returns a check for the WebSocket upgrade. A browser sends
// the origin of the page that opens the connection; it has to be the host
// that serves the connection or one of the extra origins. Requests without
// an origin do not come from a browser page and pass.
func OriginChecker(extra []string) func(*http.Request) bool {
	allowed := make(map[string]struct{}, len(extra))
	for _, origin := range extra {
		origin = strings.TrimSpace(origin)
		if origin != "" {
			allowed[strings.ToLower(origin)] = struct{}{}
		}
	}

	return func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true
		}
		if _, ok := allowed[strings.ToLower(origin)]; ok {
			return true
		}
		parsed, err := url.Parse(origin)
		if err != nil {
			return false
		}
		return strings.EqualFold(parsed.Host, r.Host)
	}
}
