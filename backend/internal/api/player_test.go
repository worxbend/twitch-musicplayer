package api

import (
	"context"
	"errors"
	"maps"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"lofi-radio-backend/internal/models"
	"lofi-radio-backend/internal/player"
	"lofi-radio-backend/internal/websocket"
)

// fakeCounter satisfies playerQueueRepo.
type fakeCounter struct {
	n   int
	err error
}

func (f fakeCounter) Count(context.Context) (int, error) { return f.n, f.err }

func playerRouter(mgr *fakeQueueManager, queue fakeCounter, hub *fakeBroadcaster, st *player.StateTracker) http.Handler {
	return RegisterRoutesHTTP(nil, nil, NewPlayerHandler(queue, mgr, hub, st, "{artist} - {title}"))
}

func TestPlayerState(t *testing.T) {
	boom := errors.New("boom")
	tests := []struct {
		name        string
		mgr         *fakeQueueManager
		queue       fakeCounter
		current     *models.Song
		wantCode    int
		wantTotal   float64
		wantCurrent bool
		wantNext    string // "" means next_song is absent
	}{
		{name: "playing", mgr: &fakeQueueManager{totalSongs: 12}, queue: fakeCounter{n: 3}, current: &models.Song{ID: "c", Title: "Rain"}, wantCode: http.StatusOK, wantTotal: 12, wantCurrent: true},
		{name: "idle omits current_song", mgr: &fakeQueueManager{totalSongs: 12}, queue: fakeCounter{n: 3}, wantCode: http.StatusOK, wantTotal: 12},
		// A library of 3 with one song blocked: total_songs counts rotation only.
		{name: "blocked songs not counted", mgr: &fakeQueueManager{totalSongs: 2}, queue: fakeCounter{n: 3}, wantCode: http.StatusOK, wantTotal: 2},
		{name: "next song", mgr: &fakeQueueManager{totalSongs: 12, items: []*models.QueueItem{{ID: "q1", SongID: "gone"}, {ID: "q2", SongID: "n", Song: &models.Song{ID: "n"}}}}, queue: fakeCounter{n: 3}, wantCode: http.StatusOK, wantTotal: 12, wantNext: "n"},
		// next_song is optional, so a failed queue read omits it instead of a 500.
		{name: "queue list error omits next_song", mgr: &fakeQueueManager{totalSongs: 12, listErr: boom, items: []*models.QueueItem{{ID: "q2", SongID: "n", Song: &models.Song{ID: "n"}}}}, queue: fakeCounter{n: 3}, wantCode: http.StatusOK, wantTotal: 12},
		{name: "song count error", mgr: &fakeQueueManager{libraryErr: boom}, wantCode: http.StatusInternalServerError},
		{name: "queue count error", mgr: &fakeQueueManager{}, queue: fakeCounter{err: boom}, wantCode: http.StatusInternalServerError},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			if tt.current != nil {
				st.SetCurrentSong(tt.current)
			}
			rec := serve(t, playerRouter(tt.mgr, tt.queue, &fakeBroadcaster{}, st), http.MethodGet, "/v1/player", "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantCode)
			}
			if tt.wantCode != http.StatusOK {
				return
			}
			var got map[string]any
			decodeBody(t, rec, &got)
			if got["total_songs"] != tt.wantTotal || got["queue_length"] != float64(3) {
				t.Fatalf("counts = %v", got)
			}
			cur, hasCurrent := got["current_song"].(map[string]any)
			if hasCurrent != tt.wantCurrent {
				t.Fatalf("current_song present = %v, want %v (%v)", hasCurrent, tt.wantCurrent, got)
			}
			if hasCurrent && cur["id"] != "c" {
				t.Fatalf("current_song = %v", cur)
			}
			elapsed, hasElapsed := got["elapsed_secs"].(float64)
			if hasElapsed != tt.wantCurrent || elapsed < 0 {
				t.Fatalf("elapsed_secs = %v, want present and >= 0 exactly when current_song is (%v)", got["elapsed_secs"], got)
			}
			next, hasNext := got["next_song"].(map[string]any)
			if hasNext != (tt.wantNext != "") || (hasNext && next["id"] != tt.wantNext) {
				t.Fatalf("next_song = %v, want id %q", got["next_song"], tt.wantNext)
			}
		})
	}
}

func TestPlayerNowPlayingText(t *testing.T) {
	tests := []struct {
		name    string
		format  string
		current *models.Song
		want    string
	}{
		{name: "artist and title", format: "{artist} - {title}", current: &models.Song{Title: "Rain", Artist: "Nujabes"}, want: "Nujabes - Rain"},
		{name: "no artist renders title only", format: "{artist} - {title}", current: &models.Song{Title: "Rain"}, want: "Rain"},
		{name: "idle renders empty body", format: "{artist} - {title}"},
		{name: "custom format with album", format: "{title} ({album})", current: &models.Song{Title: "Rain", Artist: "Nujabes", Album: "Modal Soul"}, want: "Rain (Modal Soul)"},
		{name: "newline in title becomes space", format: "{artist} - {title}", current: &models.Song{Title: "Rain\nDrops", Artist: "Nujabes"}, want: "Nujabes - Rain Drops"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			if tt.current != nil {
				st.SetCurrentSong(tt.current)
			}
			h := NewPlayerHandler(fakeCounter{}, &fakeQueueManager{}, &fakeBroadcaster{}, st, tt.format)
			rec := serve(t, RegisterRoutesHTTP(nil, nil, h), http.MethodGet, "/v1/now-playing.txt", "", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			if got := rec.Body.String(); got != tt.want {
				t.Errorf("body = %q, want %q", got, tt.want)
			}
			if got := rec.Header().Get("Content-Type"); got != "text/plain; charset=utf-8" {
				t.Errorf("Content-Type = %q", got)
			}
			if got := rec.Header().Get("Cache-Control"); got != "no-store" {
				t.Errorf("Cache-Control = %q", got)
			}
		})
	}
}

func TestPlayerNowPlayingTextIdle(t *testing.T) {
	playing := &models.Song{Title: "Rain", Artist: "Nujabes"}
	tests := []struct {
		name     string
		current  *models.Song
		query    string
		wantCode int
		want     string
	}{
		{name: "playing ignores idle", current: playing, query: "?idle=x", wantCode: http.StatusOK, want: "Nujabes - Rain"},
		{name: "idle text while idle", query: "?idle=Radio%20is%20idle", wantCode: http.StatusOK, want: "Radio is idle"},
		{name: "no idle param keeps empty body", wantCode: http.StatusOK},
		{name: "CR LF flattened and trimmed", query: "?idle=%0D%0Aoff%0D%0Aair%0A", wantCode: http.StatusOK, want: "off  air"},
		{name: "tab flattened", query: "?idle=a%09b", wantCode: http.StatusOK, want: "a b"},
		{name: "NUL flattened", query: "?idle=a%00b", wantCode: http.StatusOK, want: "a b"},
		{name: "leading ESC flattened and trimmed", query: "?idle=%1B%5B31mx", wantCode: http.StatusOK, want: "[31mx"},
		{name: "C1 NEL flattened", query: "?idle=a%C2%85b", wantCode: http.StatusOK, want: "a b"},
		{name: "line separator flattened", query: "?idle=a%E2%80%A8b", wantCode: http.StatusOK, want: "a b"},
		{name: "only tabs keeps empty body", query: "?idle=%09%09", wantCode: http.StatusOK},
		{name: "200 multibyte runes accepted", query: "?idle=" + url.QueryEscape(strings.Repeat("é", 200)), wantCode: http.StatusOK, want: strings.Repeat("é", 200)},
		{name: "201 runes rejected", query: "?idle=" + strings.Repeat("a", 201), wantCode: http.StatusBadRequest},
		{name: "201 runes rejected while playing", current: playing, query: "?idle=" + strings.Repeat("a", 201), wantCode: http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			if tt.current != nil {
				st.SetCurrentSong(tt.current)
			}
			h := NewPlayerHandler(fakeCounter{}, &fakeQueueManager{}, &fakeBroadcaster{}, st, "{artist} - {title}")
			rec := serve(t, RegisterRoutesHTTP(nil, nil, h), http.MethodGet, "/v1/now-playing.txt"+tt.query, "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tt.wantCode, rec.Body.String())
			}
			if tt.wantCode != http.StatusOK {
				var body map[string]string
				decodeBody(t, rec, &body)
				if body["error"] != "idle must be at most 200 characters" {
					t.Fatalf("error body = %v", body)
				}
				return
			}
			if got := rec.Body.String(); got != tt.want {
				t.Errorf("body = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestPlayerNowPlayingTextFormat(t *testing.T) {
	playing := &models.Song{Title: "Rain", Artist: "Nujabes", Album: "Modal Soul"}
	tooLong := "{title}" + strings.Repeat("a", maxNowPlayingFormatRunes-len("{title}")+1)
	exact := "{title}" + strings.Repeat("é", maxNowPlayingFormatRunes-len("{title}"))
	const tooLongErr = "format must be at most 200 characters"
	const noPlaceholderErr = "format must contain {title} or {artist}"
	tests := []struct {
		name     string
		current  *models.Song
		query    string
		wantCode int
		want     string // body on 200, error message otherwise
	}{
		{name: "custom format applied", current: playing, query: "?format=" + url.QueryEscape("{title} by {artist}"), wantCode: http.StatusOK, want: "Rain by Nujabes"},
		{name: "album rendered", current: playing, query: "?format=" + url.QueryEscape("{title} ({album})"), wantCode: http.StatusOK, want: "Rain (Modal Soul)"},
		{name: "newline in format becomes space", current: playing, query: "?format=" + url.QueryEscape("{title}\nby {artist}"), wantCode: http.StatusOK, want: "Rain by Nujabes"},
		{name: "empty format uses config", current: playing, query: "?format=", wantCode: http.StatusOK, want: "Nujabes - Rain"},
		{name: "whitespace format uses config", current: playing, query: "?format=%20%09", wantCode: http.StatusOK, want: "Nujabes - Rain"},
		{name: "no artist renders title only", current: &models.Song{Title: "Rain"}, query: "?format=" + url.QueryEscape("{title} by {artist}"), wantCode: http.StatusOK, want: "Rain"},
		{name: "exactly 200 runes accepted", current: playing, query: "?format=" + url.QueryEscape(exact), wantCode: http.StatusOK, want: "Rain" + strings.Repeat("é", maxNowPlayingFormatRunes-len("{title}"))},
		{name: "idle with valid format returns idle text", query: "?idle=Offline&format=" + url.QueryEscape("{title} by {artist}"), wantCode: http.StatusOK, want: "Offline"},
		{name: "no placeholder rejected", current: playing, query: "?format=" + url.QueryEscape("{album}"), wantCode: http.StatusBadRequest, want: noPlaceholderErr},
		{name: "201 runes rejected", current: playing, query: "?format=" + url.QueryEscape(tooLong), wantCode: http.StatusBadRequest, want: tooLongErr},
		{name: "invalid format rejected while idle", query: "?idle=Offline&format=hello", wantCode: http.StatusBadRequest, want: noPlaceholderErr},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			if tt.current != nil {
				st.SetCurrentSong(tt.current)
			}
			h := NewPlayerHandler(fakeCounter{}, &fakeQueueManager{}, &fakeBroadcaster{}, st, "{artist} - {title}")
			rec := serve(t, RegisterRoutesHTTP(nil, nil, h), http.MethodGet, "/v1/now-playing.txt"+tt.query, "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tt.wantCode, rec.Body.String())
			}
			if tt.wantCode != http.StatusOK {
				var body map[string]string
				decodeBody(t, rec, &body)
				if body["error"] != tt.want {
					t.Fatalf("error body = %v, want error %q", body, tt.want)
				}
				return
			}
			if got := rec.Body.String(); got != tt.want {
				t.Errorf("body = %q, want %q", got, tt.want)
			}
			if got := rec.Header().Get("Cache-Control"); got != "no-store" {
				t.Errorf("Cache-Control = %q", got)
			}
		})
	}
}

func TestPlayerSkip(t *testing.T) {
	playable := &models.QueueItem{ID: "q1", SongID: "n", Song: &models.Song{ID: "n"}}
	// dead is an entry whose song left the library: ListQueue reports Song=nil.
	dead := &models.QueueItem{ID: "q2", SongID: "gone"}
	tests := []struct {
		name          string
		mgr           *fakeQueueManager
		wantCode      int
		wantBody      map[string]string
		wantBroadcast bool
	}{
		{name: "manual_only, empty queue", mgr: &fakeQueueManager{}, wantCode: http.StatusConflict, wantBody: map[string]string{"error": "queue is empty"}},
		{name: "manual_only, only dead entries", mgr: &fakeQueueManager{items: []*models.QueueItem{dead}}, wantCode: http.StatusConflict, wantBody: map[string]string{"error": "queue is empty"}},
		{name: "manual_only, playable entry", mgr: &fakeQueueManager{items: []*models.QueueItem{dead, playable}}, wantCode: http.StatusOK, wantBody: map[string]string{"message": "skip broadcast"}, wantBroadcast: true},
		{name: "auto-select, empty queue", mgr: &fakeQueueManager{autoSelects: true}, wantCode: http.StatusOK, wantBody: map[string]string{"message": "skip broadcast"}, wantBroadcast: true},
		{name: "list error", mgr: &fakeQueueManager{autoSelects: true, listErr: errors.New("boom")}, wantCode: http.StatusInternalServerError, wantBody: map[string]string{"error": "failed to skip current song"}},
		{name: "auto-select, empty queue, empty library", mgr: &fakeQueueManager{autoSelects: true, emptyLibrary: true}, wantCode: http.StatusConflict, wantBody: map[string]string{"error": "no songs available"}},
		{name: "auto-select, library count error", mgr: &fakeQueueManager{autoSelects: true, libraryErr: errors.New("boom")}, wantCode: http.StatusInternalServerError, wantBody: map[string]string{"error": "failed to skip current song"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			hub := &fakeBroadcaster{}
			h := NewPlayerHandler(fakeCounter{}, tt.mgr, hub, player.NewStateTracker(), "{artist} - {title}")
			rec := serve(t, RegisterRoutesHTTP(nil, nil, h), http.MethodPost, "/v1/player:skip", "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tt.wantCode, rec.Body.String())
			}
			var body map[string]string
			decodeBody(t, rec, &body)
			if !maps.Equal(body, tt.wantBody) {
				t.Fatalf("body = %v, want %v", body, tt.wantBody)
			}
			wantMsgs := 0
			if tt.wantBroadcast {
				wantMsgs = 1
			}
			if len(hub.msgs) != wantMsgs || (wantMsgs == 1 && hub.msgs[0].Type != websocket.MsgSkipNow) {
				t.Fatalf("broadcasts = %v, want %d %s", hub.types(), wantMsgs, websocket.MsgSkipNow)
			}
		})
	}
}

func TestPlayerHistory(t *testing.T) {
	tests := []struct {
		name      string
		target    string
		songs     int
		wantCode  int
		wantTotal int
	}{
		{name: "empty", target: "/v1/history", wantCode: http.StatusOK},
		{name: "default limit", target: "/v1/history", songs: 3, wantCode: http.StatusOK, wantTotal: 3},
		{name: "limit 2", target: "/v1/history?limit=2", songs: 3, wantCode: http.StatusOK, wantTotal: 2},
		{name: "limit clamped", target: "/v1/history?limit=5000", songs: player.MaxHistory + 5, wantCode: http.StatusOK, wantTotal: player.MaxHistory},
		{name: "non-integer limit", target: "/v1/history?limit=abc", wantCode: http.StatusBadRequest},
		{name: "zero limit", target: "/v1/history?limit=0", wantCode: http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			for i := range tt.songs {
				st.SetCurrentSong(&models.Song{ID: strconv.Itoa(i)})
			}
			rec := serve(t, playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, st), http.MethodGet, tt.target, "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tt.wantCode, rec.Body.String())
			}
			if tt.wantCode != http.StatusOK {
				var body map[string]string
				decodeBody(t, rec, &body)
				if body["error"] != "limit must be a positive integer" {
					t.Fatalf("error body = %v", body)
				}
				return
			}
			var got struct {
				Items []map[string]any `json:"items"`
				Total *int             `json:"total"`
			}
			decodeBody(t, rec, &got)
			if got.Items == nil || got.Total == nil || *got.Total != tt.wantTotal || len(got.Items) != tt.wantTotal {
				t.Fatalf("body = %s, want %d items", rec.Body.String(), tt.wantTotal)
			}
			for i, item := range got.Items {
				song, _ := item["song"].(map[string]any)
				if want := strconv.Itoa(tt.songs - 1 - i); song["id"] != want {
					t.Fatalf("items[%d].song.id = %v, want %s (newest first)", i, song["id"], want)
				}
				if _, ok := item["started_at"].(string); !ok {
					t.Fatalf("items[%d] missing started_at: %v", i, item)
				}
			}
		})
	}
}

func TestPlayerHistoryText(t *testing.T) {
	manySongs := make([]models.Song, player.MaxHistory+5)
	manyTexts := make([]string, player.MaxHistory)
	for i := range manySongs {
		manySongs[i] = models.Song{Title: "t" + strconv.Itoa(i)}
	}
	for i := range manyTexts {
		manyTexts[i] = "t" + strconv.Itoa(i+5)
	}
	tests := []struct {
		name      string
		target    string
		songs     []models.Song
		wantCode  int
		wantError string
		wantTexts []string
	}{
		{name: "empty history", target: "/v1/history?format=text", wantCode: http.StatusOK},
		{
			name:   "oldest first",
			target: "/v1/history?format=text",
			songs: []models.Song{
				{Artist: "A", Title: "one"},
				{Artist: "B", Title: "two"},
				{Artist: "C", Title: "three"},
			},
			wantCode:  http.StatusOK,
			wantTexts: []string{"A - one", "B - two", "C - three"},
		},
		{name: "limit keeps the newest", target: "/v1/history?format=text&limit=2", songs: []models.Song{{Title: "a"}, {Title: "b"}, {Title: "c"}}, wantCode: http.StatusOK, wantTexts: []string{"b", "c"}},
		{name: "limit clamped", target: "/v1/history?format=text&limit=5000", songs: manySongs, wantCode: http.StatusOK, wantTexts: manyTexts},
		{name: "no artist", target: "/v1/history?format=text", songs: []models.Song{{Title: "solo"}}, wantCode: http.StatusOK, wantTexts: []string{"solo"}},
		{name: "empty title uses filename", target: "/v1/history?format=text", songs: []models.Song{{Artist: "A", Filename: "rainy.day.mp3"}}, wantCode: http.StatusOK, wantTexts: []string{"A - rainy.day"}},
		{name: "control chars stay on one line", target: "/v1/history?format=text", songs: []models.Song{{Artist: "A\r", Title: "x\ny\u2028z"}, {Title: "next"}}, wantCode: http.StatusOK, wantTexts: []string{"A - x y z", "next"}},
		{name: "blank artist renders the title alone", target: "/v1/history?format=text", songs: []models.Song{{Artist: "  ", Title: "one"}, {Artist: "\x00", Title: "two"}}, wantCode: http.StatusOK, wantTexts: []string{"one", "two"}},
		{name: "blank title uses filename", target: "/v1/history?format=text", songs: []models.Song{{Artist: "A", Title: " \x00 ", Filename: "rainy.day.mp3"}}, wantCode: http.StatusOK, wantTexts: []string{"A - rainy.day"}},
		{name: "zero limit", target: "/v1/history?format=text&limit=0", wantCode: http.StatusBadRequest, wantError: "limit must be a positive integer"},
		{name: "unknown format", target: "/v1/history?format=xml", wantCode: http.StatusBadRequest, wantError: "format must be json or text"},
	}
	linePattern := regexp.MustCompile(`^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC  (.*)$`)
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := player.NewStateTracker()
			for i := range tt.songs {
				st.SetCurrentSong(&tt.songs[i])
			}
			rec := serve(t, playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, st), http.MethodGet, tt.target, "", nil)
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tt.wantCode, rec.Body.String())
			}
			if tt.wantError != "" {
				var body map[string]string
				decodeBody(t, rec, &body)
				if body["error"] != tt.wantError {
					t.Fatalf("error body = %v, want %q", body, tt.wantError)
				}
				return
			}
			if got := rec.Header().Get("Content-Type"); got != "text/plain; charset=utf-8" {
				t.Fatalf("Content-Type = %q", got)
			}
			if got := rec.Header().Get("Cache-Control"); got != "no-store" {
				t.Fatalf("Cache-Control = %q", got)
			}
			body := rec.Body.String()
			if len(tt.wantTexts) == 0 {
				if body != "" {
					t.Fatalf("body = %q, want empty", body)
				}
				return
			}
			lines := strings.Split(strings.TrimSuffix(body, "\n"), "\n")
			if len(lines) != len(tt.wantTexts) {
				t.Fatalf("got %d lines, want %d:\n%s", len(lines), len(tt.wantTexts), body)
			}
			for i, line := range lines {
				m := linePattern.FindStringSubmatch(line)
				if m == nil || m[1] != tt.wantTexts[i] {
					t.Fatalf("line %d = %q, want timestamp + %q", i, line, tt.wantTexts[i])
				}
			}
		})
	}
}

// sinceTracker holds 30 starts, "0".."29", one minute apart from
// 2026-01-01T00:00:00Z, so ?since=2026-01-01T00:05:00Z covers "5".."29".
func sinceTracker() *player.StateTracker {
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	entries := make([]player.PlayEntry, 30)
	for i := range entries {
		entries[i] = player.PlayEntry{
			Song:      models.Song{ID: strconv.Itoa(i), Title: "t" + strconv.Itoa(i)},
			StartedAt: start.Add(time.Duration(i) * time.Minute),
		}
	}
	st := player.NewStateTracker()
	st.LoadHistory(entries)
	return st
}

func TestPlayerHistorySince(t *testing.T) {
	tests := []struct {
		name      string
		target    string
		wantFirst int // newest id
		wantTotal int
	}{
		{name: "no limit returns the whole window", target: "/v1/history?since=2026-01-01T00:05:00Z", wantFirst: 29, wantTotal: 25},
		{name: "offset is honored", target: "/v1/history?since=2026-01-01T02:25:00%2B02:00", wantFirst: 29, wantTotal: 5},
		{name: "explicit limit keeps the newest", target: "/v1/history?since=2026-01-01T00:05:00Z&limit=3", wantFirst: 29, wantTotal: 3},
		{name: "future since is empty", target: "/v1/history?since=2026-01-02T00:00:00Z", wantTotal: 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(t, playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, sinceTracker()), http.MethodGet, tt.target, "", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d (%s)", rec.Code, rec.Body.String())
			}
			var got struct {
				Items []player.PlayEntry `json:"items"`
				Total int                `json:"total"`
			}
			decodeBody(t, rec, &got)
			if got.Total != tt.wantTotal || len(got.Items) != tt.wantTotal {
				t.Fatalf("total = %d, items = %d, want %d", got.Total, len(got.Items), tt.wantTotal)
			}
			for i, item := range got.Items {
				if want := strconv.Itoa(tt.wantFirst - i); item.Song.ID != want {
					t.Fatalf("items[%d].song.id = %s, want %s (newest first)", i, item.Song.ID, want)
				}
			}
		})
	}
}

func TestPlayerHistorySinceText(t *testing.T) {
	rec := serve(t, playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, sinceTracker()), http.MethodGet, "/v1/history?format=text&since=2026-01-01T00:05:00Z", "", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d (%s)", rec.Code, rec.Body.String())
	}
	lines := strings.Split(strings.TrimSuffix(rec.Body.String(), "\n"), "\n")
	if len(lines) != 25 {
		t.Fatalf("got %d lines, want 25:\n%s", len(lines), rec.Body.String())
	}
	if lines[0] != "2026-01-01 00:05 UTC  t5" || lines[24] != "2026-01-01 00:29 UTC  t29" {
		t.Fatalf("lines = %q..%q, want t5..t29 oldest first", lines[0], lines[24])
	}
}

func TestPlayerHistoryRejectsBadSince(t *testing.T) {
	for _, target := range []string{
		"/v1/history?since=yesterday",
		"/v1/history?since=2026-01-01",
		"/v1/history?format=text&since=2026-01-01T00:00:00",
	} {
		rec := serve(t, playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, sinceTracker()), http.MethodGet, target, "", nil)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s: status = %d, want 400", target, rec.Code)
		}
		var body map[string]string
		decodeBody(t, rec, &body)
		if body["error"] != "since must be an RFC3339 time" {
			t.Fatalf("%s: error body = %v", target, body)
		}
	}
}

func TestPlayerHistoryFormatJSONMatchesDefault(t *testing.T) {
	st := player.NewStateTracker()
	st.SetCurrentSong(&models.Song{ID: "1", Title: "one"})
	st.SetCurrentSong(&models.Song{ID: "2", Title: "two"})
	h := playerRouter(&fakeQueueManager{}, fakeCounter{}, &fakeBroadcaster{}, st)
	def := serve(t, h, http.MethodGet, "/v1/history", "", nil)
	explicit := serve(t, h, http.MethodGet, "/v1/history?format=json", "", nil)
	if explicit.Code != http.StatusOK || explicit.Body.String() != def.Body.String() {
		t.Fatalf("format=json = %d %s, want %s", explicit.Code, explicit.Body.String(), def.Body.String())
	}
}
