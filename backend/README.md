<div align="center">

# 🎛️ Lofi Radio — Backend

**The DJ.** Indexes your MP3s, decides what plays next, streams the bytes, and tells every
connected client what to do over WebSocket.

`Go 1.27` · `Chi` · `Gorilla WebSocket` · `fsnotify` · `Bloom filter` · **no database**

</div>

---

## 🚀 Run Locally

```bash
cp .env.example .env
cp config.example.toml config.toml
mkdir -p music
go mod download
go run ./cmd/api
```

Drop `.mp3` files into `music/`. Existing files are scanned at startup and new ones are
picked up live by the filesystem watcher — including files added to nested subfolders. 📁

## 🔨 Make Targets

```bash
make check      # CI gates: toolchains, fmt-check, tidy-check, vet, staticcheck, test, vulncheck, build
make build      # compile the binary
make run        # go run ./cmd/api (no binary)
make test       # go test -race ./...
make fmt-check  # fail if gofmt would change a file
make tidy-check # fail if go mod tidy would change go.mod or go.sum
make vet        # go vet ./...
make staticcheck # staticcheck at the version pinned in this Makefile
make vulncheck  # govulncheck at the version pinned in this Makefile
make watch      # live reload with pinned air (no global install)
make clean      # remove build artifacts
```

The CI backend job runs these Makefile targets, so the Makefile versions are the CI versions.

## ⚙️ Configuration

The backend reads `config.toml` unless `LOFI_CONFIG` points at another TOML file.
Copy it from the template `config.example.toml`; it is local and untracked. A missing
`config.toml` means built-in defaults.
Environment variables take precedence over TOML values:

| Variable | Overrides | Default |
|:--|:--|:--|
| `LOFI_CONFIG` | config file location | `config.toml` |
| `PORT` | `server.port` | `8080` |
| `BASE_URL` | `server.base_url` | `http://localhost:8080` |
| `ALLOWED_ORIGINS` | `server.allowed_origins` (comma-separated) | `http://localhost:3000,http://127.0.0.1:3000` |
| `MUSIC_DIR` | `music.dir` | `./music` |
| `BLOOM_PATH` | `bloom.path` | `./lofi-radio.bloom` |

Shuffle and queue strategies are TOML-only. See `.env.example` and `config.example.toml`.

## 🌐 Endpoints

**Service**

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/health` | Health probe: `503 {"status":"starting"}` until the startup scan finishes, then `200` |
| `HEAD` | `/health` | Health probe without a body (`wget --spider`) |
| `GET` | `/ws` | WebSocket playback channel |
| `GET` | `/swagger` | Interactive API explorer |
| `GET` | `/openapi.yaml` | Raw OpenAPI spec |

**Songs**

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/v1/songs` | List the library (`?q=` to search title/artist/album/filename) |
| `GET` | `/v1/songs/{id}` | One song's metadata |
| `GET` | `/v1/songs/{id}/content` | Stream audio bytes — supports HTTP Range, so seeking works |
| `GET` | `/v1/songs/{id}:stream` | Alias of `/content` |
| `GET` | `/v1/songs/{id}/cover` | Embedded album art (`404` when the file has none) |
| `POST` | `/v1/songs/{id}:block` | Pull a song out of rotation, persisted across restarts |
| `POST` | `/v1/songs/{id}:unblock` | Put a blocked song back in rotation |
| `GET` | `/v1/blocked` | List blocked songs |

**Queue**

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/v1/queue` | Current queue, song metadata included |
| `POST` | `/v1/queue` | Append a song — body `{"song_id":"..."}` |
| `DELETE` | `/v1/queue/{id}` | Remove one queue entry by **queue item** ID |
| `POST` | `/v1/queue/{id}:move` | Move one queue entry up or down one place — body `{"direction":"up"}` |
| `POST` | `/v1/queue:skip` | Broadcast `skip_now` and return the upcoming song (no dequeue) |
| `POST` | `/v1/queue:clear` | Empty the queue |
| `POST` | `/v1/queue:play-next` | Jump a song to the front and broadcast `skip_now` |

**Player**

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/v1/player` | Current song, queue length, library size |
| `POST` | `/v1/player:skip` | Broadcast `skip_now` to every audio client |
| `GET` | `/v1/history` | Recently played songs, newest first (`?limit=`) |
| `GET` | `/v1/now-playing.txt` | Current track as one plain-text line for chat bots |

## 🔌 WebSocket Flow

Client announces it is ready:

```json
{"type":"need_song"}
```

Server picks a track and replies:

```json
{"type":"play_song","payload":{"song":{},"stream_url":"http://localhost:8080/v1/songs/{id}/content","history_id":"...","queue_depth":0}}
```

Client reports the track is done — in practice sent a few seconds *early*, to start the
crossfade before the audio actually runs out:

```json
{"type":"song_finished","payload":{"song_id":"...","history_id":"..."}}
```

The server selects the next track and sends another `play_song`. Between those, the client
may send `{"type":"peek_next"}` to have the next URL buffered without dequeuing it. 🎚️

> `history_id` is a per-playback correlation ID generated fresh for each `play_song`. It
> lets the client ignore stale callbacks from a track that has already been replaced. A
> bounded in-memory history (the last 50 starts, `internal/player/state.go`) serves
> `GET /v1/history` and is lost on restart; only the Bloom filter is persisted to disk.

## 🗃️ Why there is no database

Song IDs are UUIDv5 hashes of the absolute file path, so they are stable across restarts
without being stored anywhere. Play history lives in a Bloom filter that is written to a
single file on shutdown and reloaded at startup.

Bloom filters have no false negatives but do have false positives, so a song may
occasionally be treated as already-played and skipped within a rotation cycle. That is the
accepted trade for zero migrations, zero CGO, and an index that starts cold instantly.

## 🧪 Tests

```bash
go test ./... -race
```

Covers the queue strategies (full-cycle coverage, no back-to-back artists, recency
weighting) and the WebSocket hub's concurrency behaviour.

## 📚 Full Documentation

- [`../docs/developer-guide.md`](../docs/developer-guide.md)
- [`../docs/api.md`](../docs/api.md)
- [`../docs/websocket-protocol.md`](../docs/websocket-protocol.md)
- [`../docs/configuration.md`](../docs/configuration.md)
- [`../docs/deployment.md`](../docs/deployment.md)
