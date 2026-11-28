package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"lofi-radio-backend/internal/api"
	"lofi-radio-backend/internal/player"
	"lofi-radio-backend/internal/websocket"
)

// Options holds all dependencies for the HTTP server.
type Options struct {
	Port         int
	Hub          *websocket.Hub
	Songs        *api.SongsHandler
	Queue        *api.QueueHandler
	Player       *api.PlayerHandler
	BaseURL      string
	QueueMgr     websocket.QueueManager
	StateTracker *player.StateTracker
	// AllowedOrigins are the browser origins allowed to open /ws, read API
	// responses and send writes. BaseURL's own origin is always allowed.
	AllowedOrigins []string
	// Ready reports whether the startup library scan has finished. Until it
	// does, /health, /v1/* and /ws answer 503. Nil means always ready.
	Ready func() bool
}

// New wires up the Chi router and returns a configured *http.Server.
func New(opts Options) *http.Server {
	return &http.Server{
		Addr:        fmt.Sprintf(":%d", opts.Port),
		Handler:     buildRoutes(opts),
		IdleTimeout: time.Minute,
		ReadTimeout: 10 * time.Second,
		// WriteTimeout guards JSON/API responses. Song streaming lifts it per
		// response in api.SongsHandler.StreamContent.
		WriteTimeout: 30 * time.Second,
	}
}

// logExcept wraps middleware.Logger but skips the given exact paths. The
// Docker healthcheck hits /health every 15s, and logging each probe buries
// real request and websocket logs on a station that runs 24/7.
func logExcept(paths ...string) func(http.Handler) http.Handler {
	skip := make(map[string]struct{}, len(paths))
	for _, p := range paths {
		skip[p] = struct{}{}
	}
	return func(next http.Handler) http.Handler {
		logged := middleware.Logger(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if _, ok := skip[r.URL.Path]; ok {
				next.ServeHTTP(w, r)
				return
			}
			logged.ServeHTTP(w, r)
		})
	}
}

// noSniff stops browsers from guessing a content type, so a response such as
// a JSON error or the plain-text now-playing feed is never run as script or
// rendered as HTML.
func noSniff(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

// requireReady answers 503 {"error":"starting"} on /v1/* and /ws until ready
// reports true, so no client sees a half-indexed library and no player gets
// a library_empty error mid-scan. /health reports readiness itself;
// /swagger and the spec stay open.
func requireReady(ready func() bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !ready() && (r.URL.Path == "/ws" || strings.HasPrefix(r.URL.Path, "/v1/")) {
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "starting"})
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// writeJSON sends body as JSON with status, matching the api package's
// responses.
func writeJSON(w http.ResponseWriter, status int, body map[string]string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body) //nolint:errcheck
}

func buildRoutes(opts Options) http.Handler {
	ready := opts.Ready
	if ready == nil {
		ready = func() bool { return true }
	}
	allowOrigin := newOriginPolicy(opts.AllowedOrigins, opts.BaseURL)
	r := chi.NewRouter()
	// First, so 404/405, CORS preflights, foreign-write 403s and recovered
	// panics carry the header too.
	r.Use(noSniff)
	r.Use(logExcept("/health"))
	r.Use(middleware.Recoverer)
	// No credentials: no endpoint uses cookies or HTTP auth.
	r.Use(cors.Handler(cors.Options{
		AllowOriginFunc: func(_ *http.Request, origin string) bool { return allowOrigin(origin) },
		AllowedMethods:  []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:  []string{"Accept", "Authorization", "Content-Type"},
		MaxAge:          300,
	}))
	r.Use(rejectForeignWrites(allowOrigin))
	// GetHead routes HEAD to the GET handler of any path without its own
	// HEAD route; net/http drops the body, so clients get headers only.
	r.Use(middleware.GetHead)
	r.Use(requireReady(ready))

	// HEAD is registered alongside GET because probes commonly use it —
	// `wget --spider` and most load balancers send HEAD, and chi would
	// otherwise answer 405 and report a healthy service as down.
	// wget exits non-zero on the 503, so container healthchecks stay
	// "starting" until the library scan has finished.
	health := func(w http.ResponseWriter, r *http.Request) {
		status, state := http.StatusOK, "up"
		if !ready() {
			status, state = http.StatusServiceUnavailable, "starting"
		}
		if r.Method == http.MethodHead {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			return
		}
		writeJSON(w, status, map[string]string{"status": state})
	}
	r.Get("/health", health)
	r.Head("/health", health)

	r.Method(http.MethodGet, "/ws", &websocket.Endpoint{
		Hub:          opts.Hub,
		QueueMgr:     opts.QueueMgr,
		BaseURL:      opts.BaseURL,
		StateTracker: opts.StateTracker,
		AllowOrigin:  allowOrigin,
	})

	r.Get("/swagger", api.ServeSwagger)
	r.Get("/openapi.yaml", api.ServeOpenAPISpec)

	api.RegisterRoutes(r, opts.Songs, opts.Queue, opts.Player)

	return r
}
