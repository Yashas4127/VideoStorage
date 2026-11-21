# Video Storage Platform: Complete Project Notes

> Goal: understand **how I built it** and explain it confidently in an interview.
> Where the hand-drawn diagram was ambiguous, I marked it *(my reading)*. Adjust to match what you actually implemented.

---

## Table of Contents

1. [One-line pitch](#1-one-line-pitch)
2. [The problem I solved](#2-the-problem-i-solved)
3. [Video basics you must know](#3-video-basics-you-must-know)
4. [Chunking](#4-chunking)
5. [Architecture](#5-architecture)
6. [Authentication: API key, secret, fingerprint, signed URL](#6-authentication)
7. [Flow 1: Upload](#7-flow-1-upload)
8. [Flow 2: Verification](#8-flow-2-verification)
9. [Flow 3: Integrity (corrupt chunks)](#9-flow-3-integrity)
10. [Flow 4: Transcoding](#10-flow-4-transcoding)
11. [Flow 5: Replication](#11-flow-5-replication)
12. [Full end-to-end flow](#12-end-to-end-flow)
13. [Interview Q&A](#13-interview-qa)
14. [Trade-offs and improvements](#14-trade-offs-and-improvements)
15. [Cheat sheet](#15-cheat-sheet)

---

## 1. One-line pitch

> "I built my own video storage platform, like a mini S3 plus a video pipeline. Clients upload large videos in **chunks** through **signed, time-limited URLs**. The platform verifies each request using an **API key and secret hash with Redis**, stores chunks across servers, creates multiple **resolutions** (1080p, 720p, 360p), and **replicates** the data across regions (India, London, USA) for durability."

---

## 2. The problem I solved

Storing a 5 GB video sounds easy, but several things go wrong at scale:

| Problem | My solution |
|---|---|
| Upload of a huge file fails at 90% | **Chunked, resumable upload** |
| Uploads are slow | **Parallel chunk upload** |
| File gets corrupted in transit | **Hash check per chunk** |
| Anyone could upload to my server | **API key/secret + signed URL** |
| Leaked URLs could be reused forever | **TTL (expiry time)** |
| Different users have different networks | **Multiple resolutions** (1080p / 720p / 360p) |
| Disk, server or data centre can die | **Replication across failure domains** |

---

## 3. Video basics you must know

### FPS (frames per second)
- **30 FPS** means 30 images per second.
- 1 second = 30 frames. 1 hour = 3600 x 30 = **108,000 frames**.

### Keyframe (I-frame) vs normal frames
```
[KEY] [P] [P] [P] [P] ... [KEY] [P] [P] [P] ...
  ^ full image             ^ full image again
```
- A **keyframe** is a complete image that needs no other frame.
- **P/B frames** store only the *difference* from earlier frames.
- You can only start decoding or seeking at a keyframe.

### Metadata
Information about the video: duration, codec, resolution, FPS and the keyframe index. It sits at the start or end of the file. Without it, a player can't properly play or seek.

---

## 4. Chunking

I split each video into pieces called **chunks**.

**Numbers from my diagram:**

| Video length | Chunks | Each chunk |
|---|---|---|
| 60 min | 250 | about 14.4 sec |
| 20 min | 83 | about 14.4 sec |
| 5 GB file | 250 | **20 MB** each |

```
Original video (5 GB)
┌──────────────────────────────────────────────┐
│ chunk0 │ chunk1 │ chunk2 │ ... │ chunk249    │
└──────────────────────────────────────────────┘
   20MB     20MB     20MB           20MB
```

**Chunks are cut at keyframe boundaries**, so each chunk is independently playable.

### Why chunk?
1. **Resumable**: re-send only the failed chunks.
2. **Parallel**: upload many chunks at once, which is faster.
3. **Integrity**: verify 20 MB instead of 5 GB.
4. **Distribution**: small pieces spread evenly across disks.
5. **Streaming**: players fetch chunk by chunk.

---

## 5. Architecture

```
                 ┌──────────────────────────────────────────────┐
                 │          VIDEO STORAGE PLATFORM              │
                 │                                              │
┌──────────┐     │  ┌────────────┐   ┌─────────┐  ┌──────────┐  │
│ Frontend │     │  │ Auth       │──►│  Redis  │  │ Database │  │
│ (browser)│     │  │ service    │   │fingerpr.│  │ key+     │  │
└────┬─────┘     │  └────────────┘   │ → user  │  │ secret   │  │
     │           │        ▲          └─────────┘  └──────────┘  │
     │           │        │                                     │
┌────┴─────┐     │  ┌─────┴──────┐   ┌──────────────────────┐   │
│ Backend  │────►│  │ Upload     │──►│ Storage nodes        │   │
│(customer)│     │  │ service    │   │ (disks / servers)    │   │
└──────────┘     │  └────────────┘   └──────────────────────┘   │
                 │                    ┌──────────────────────┐   │
                 │                    │ Transcoder (workers) │   │
                 │                    └──────────────────────┘   │
                 └──────────────────────────────────────────────┘
```

| Component | Responsibility |
|---|---|
| **Frontend** | Splits the video into chunks and uploads them directly to the platform |
| **Backend** (customer's server) | Stores the **API key and secret** safely and asks the platform for a signed URL |
| **Auth service** | Validates credentials, creates and verifies fingerprints |
| **Redis** | Fast lookup of `fingerprint → user id` (for example `fhsafhksdfa → 1`) |
| **Database** | Durable table of `API key \| API secret` |
| **Upload service** | Receives chunks, verifies them, writes them to storage |
| **Storage nodes** | Disks and servers (for example the 1 TB disk) that hold the chunks |
| **Transcoder** | Creates 1080p, 720p and 360p versions |

> **Key idea:** the secret stays only on the customer's **backend**. The frontend only ever sees a temporary signed URL.

---

## 6. Authentication

### 6.1 Credentials
Each user gets:
```
API key     → public identifier ("who are you")
API secret  → private password   ("prove it")
```
Stored in the DB as `APIkey | API secret`.

### 6.2 Fingerprint
```
fingerprint = hash( API key + ttl + API secret )
```

```
 API key ─┐
 ttl ─────┼──► hashing ──► fingerprint  (e.g. "fhsafhksdfa")
 API secret┘
```

### 6.3 Signed URL
```
https://videoStorageserver.com/user=rohit_negi9/ttl=10.30pm/fingerPrint=fhsafhksdfa
```

| Part | Meaning |
|---|---|
| `user=rohit_negi9` | Who is uploading |
| `ttl=10.30pm` | The URL expires at this time |
| `fingerPrint=...` | Proof that the URL was generated by someone who knows the secret |

### Why this is secure
- The **secret is never in the URL**, only a one-way hash of it.
- Without the secret, nobody can create a valid fingerprint.
- If someone edits `user=` or `ttl=`, the recomputed hash won't match.
- After `ttl`, the URL is dead.

---

## 7. Flow 1: Upload

```
Frontend          Backend            Platform              Redis / DB
   │                 │                   │                      │
   │ 1. want to      │                   │                      │
   │    upload       │                   │                      │
   ├────────────────►│                   │                      │
   │                 │ 2. request URL    │                      │
   │                 │  (key + secret)   │                      │
   │                 ├──────────────────►│                      │
   │                 │                   │ 3. validate key/secret
   │                 │                   ├─────────────────────►│
   │                 │                   │ 4. fingerprint =     │
   │                 │                   │   hash(key+ttl+secret)
   │                 │                   │ 5. save fingerprint  │
   │                 │                   │    → user (with TTL) │
   │                 │                   ├─────────────────────►│
   │                 │ 6. signed URL     │                      │
   │                 │◄──────────────────┤                      │
   │ 7. signed URL   │                   │                      │
   │◄────────────────┤                   │                      │
   │                                     │                      │
   │ 8. upload chunk0 … chunk249 (parallel) to signed URL       │
   ├────────────────────────────────────►│                      │
   │                                     │ 9. verify (Flow 2)   │
   │                                     │ 10. store chunk      │
   │ 11. ACK per chunk                   │                      │
   │◄────────────────────────────────────┤                      │
```

### Step by step
1. The user picks a video in the frontend.
2. The frontend asks **its own backend** for an upload URL.
3. The backend calls the platform with **API key + secret**.
4. The platform validates them and builds the **fingerprint**.
5. The fingerprint is saved in **Redis** with an expiry.
6. The signed URL goes back to the frontend through the backend.
7. The frontend **splits the video** into chunks.
8. Chunks are uploaded **directly** to the platform (the backend is not involved).
9. The platform verifies, stores and acknowledges each chunk.

### Why upload directly from the frontend?
If a 5 GB file went through the customer's backend, it would waste their bandwidth and compute. The backend only does the cheap job of getting a URL.

---

## 8. Flow 2: Verification

Every chunk request is verified.

```
Request: user + ttl + fingerprint
              │
              ▼
      ttl expired? ───yes──► ❌ 403
              │ no
              ▼
   fingerprint in Redis? ───no──► ❌ 401
              │ yes → user id (e.g. 1)
              ▼
   fetch API secret for user from DB
              │
              ▼
   recompute hash(key + ttl + secret)
              │
              ▼
   equals fingerprint? ───no──► ❌ tampered
              │ yes
              ▼
   ✅ accept chunk → store as  rohitUpload/chunkN
```

**Why Redis?** Every chunk (250 per video) needs a check. Redis answers in milliseconds from memory and supports automatic expiry. The **DB** remains the durable source of truth.

---

## 9. Flow 3: Integrity

*(This answers the "corrupt????" note in my diagram.)*

```
Client:
  chunk ──► compute hash (SHA-256) ──► send chunk + hash
                                              │
Server:                                       ▼
  receive chunk ──► recompute hash ──► same?
                                        ├─ ✅ yes → store + ACK
                                        └─ ❌ no  → reject, client re-sends this chunk only
```

### Storage layout
```
rohitUpload:
   chunk0, chunk1, chunk2, ... chunk249
```

### Completion
- A **manifest** lists the chunk order.
- When all 250 chunks are present, the upload is **complete** and post-processing starts.

### Resuming
Client asks "which chunks do you have?" and the server replies with the list. The client uploads only the **missing** ones.

---

## 10. Flow 4: Transcoding

*(my reading of the middle-right of the diagram)*

```
                    ┌──► 1080p  → 3 GB
Original 5GB 1080p ─┼──► 720p   → 2 GB
      Transcoder    └──► 360p   → 1 GB
```

- The upload is **re-encoded** into several qualities.
- This enables **adaptive bitrate streaming**: slow network gets 360p, fast network gets 1080p, and the player can switch mid-video.
- Transcoding is heavy, so it is **asynchronous**: a queue plus worker nodes. The user does not wait for it.

```
Upload complete ──► Queue ──► Worker 1 (1080p)
                         ├──► Worker 2 (720p)
                         └──► Worker 3 (360p)
```

---

## 11. Flow 5: Replication

```
          Stored video
               │
   ┌───────────┼───────────┐
   ▼           ▼           ▼
 India       London        USA
```

### Failure domains (from my diagram)
```
Disk → Server → Building → City → State → Country
```

| What fails | What protects me |
|---|---|
| A disk | Copy on another disk |
| A server | Copy on another server |
| A building (power, fire) | Copy in another building |
| A city | Copy in another city |
| A whole country or region | Copy in another country |

> **Rule:** replicas must **not share a failure domain**. Three copies on the same rack is not real redundancy.

### Extra benefits
- **Lower latency**: users stream from the nearest region.
- **Compliance**: some data must stay in a region.

### The 1 TB disk
Many chunks from many users share one physical disk. So I need capacity tracking, placement rules and rebalancing.

---

## 12. End-to-end flow

```
┌─────────┐   ┌─────────┐   ┌──────────────────────────────────────┐
│Frontend │──►│ Backend │──►│ Platform: validate key+secret        │
└────┬────┘   └─────────┘   │  → fingerprint → Redis → signed URL  │
     │                      └──────────────────────────────────────┘
     │  signed URL
     ▼
 Split video into chunks (keyframe aligned, ~20MB)
     │
     ▼
 Upload chunks in parallel ──► Verify (TTL + Redis + hash)
     │                              │
     │                              ▼
     │                    Check chunk hash ──► store chunkN
     ▼
 All 250 chunks present? ──► mark complete
     │
     ▼
 Queue ──► Transcoder ──► 1080p / 720p / 360p
     │
     ▼
 Replicate ──► India / London / USA
     │
     ▼
 Viewer streams from nearest region at suitable quality
```

---

## 13. Interview Q&A

**Q1. Explain your project in 1 minute.**
Use the pitch from section 1, then walk through: signed URL, chunked upload, verification, transcoding, replication.

**Q2. Why chunking?**
Resumable and parallel uploads, per-chunk integrity checks, even storage distribution, and chunk-wise streaming.

**Q3. What is a keyframe?**
A complete frame that doesn't depend on earlier ones. Chunks must start at keyframes, or they can't be decoded independently.

**Q4. How do you detect a corrupt chunk?**
The client sends a hash with each chunk. The server recomputes it and compares. On a mismatch, only that chunk is re-sent. A manifest check confirms all chunks exist.

**Q5. Why a signed URL instead of the API key?**
The secret stays on the customer's backend. The URL is temporary, scoped to a user and can't be forged without the secret.

**Q6. What if the signed URL leaks?**
It expires at the TTL. I can also delete the Redis entry to revoke it immediately, scope it to a single upload and add rate limits.

**Q7. Why Redis and not just the DB?**
The check runs on every chunk, so it needs to be very fast. Redis is in-memory and has built-in expiry. The DB is the durable source for keys and secrets.

**Q8. Why hash and not send the secret?**
Hashing is one-way. Someone who sees the URL can't recover the secret or create a new valid URL.

**Q9. How do you handle failure mid-upload?**
Stored chunks stay. The client asks which chunks exist and uploads the rest. Abandoned uploads are cleaned up after a timeout.

**Q10. How is data durable?**
Replicated across disks, servers, buildings, cities and countries so that no single failure domain holds every copy.

**Q11. Why multiple resolutions?**
Adaptive streaming for different devices and networks, and it saves bandwidth. The cost is extra storage (5 GB original becomes about 6 GB of renditions).

**Q12. Why is transcoding async?**
It is CPU/GPU heavy and slow. A queue with workers keeps uploads fast and lets me scale workers independently.

**Q13. How would you scale it?**
- Stateless upload servers behind a load balancer
- Shard metadata by user or video ID
- Autoscaled transcoding workers
- Consistent hashing for chunk placement
- A CDN for reads

---

## 14. Trade-offs and improvements

| Decision | Benefit | Cost |
|---|---|---|
| Smaller chunks | Better resumability | More requests and metadata |
| More replicas | Higher durability | More storage cost |
| Sync replication | Strong consistency | Higher upload latency |
| Async replication | Fast uploads | Small risk window |
| Redis for fingerprints | Very fast checks | Another system to run and keep consistent |

**Things I could improve** (good to mention at the end of an interview):
- **Erasure coding** instead of full copies, to cut storage cost.
- A **CDN** in front for playback.
- **Monitoring and alerting** on failed chunks and replication lag.
- **Per-user quotas** and rate limits.
- **Encryption at rest** and in transit.
- **Garbage collection** of incomplete uploads.

---

## 15. Cheat sheet

```
Chunk size       : ~20 MB  (250 chunks for 5 GB / 1 hour)
Chunk boundary   : keyframes
Auth             : API key (public) + API secret (private, backend only)
Fingerprint      : hash(API key + ttl + API secret)
Signed URL       : /user=<id>/ttl=<time>/fingerPrint=<hash>
Fast check       : Redis  fingerprint → user id
Durable store    : DB with key + secret
Integrity        : hash per chunk + manifest
Qualities        : 1080p (3GB), 720p (2GB), 360p (1GB)
Replication      : India, London, USA
Failure domains  : Disk → Server → Building → City → State → Country
Processing       : Upload → Verify → Store → Queue → Transcode → Replicate → Serve
```

### 30-second summary to memorise
> "Frontend asks my backend for an upload URL. The backend calls the platform with API key and secret. The platform returns a signed URL containing a TTL and a fingerprint hash, and keeps the fingerprint in Redis. The frontend splits the video into keyframe-aligned chunks and uploads them in parallel. Each chunk is verified (TTL, Redis, hash recompute, integrity hash) and stored. Once all chunks arrive, async workers transcode 1080p, 720p and 360p, and the data is replicated across India, London and USA so no single failure can lose it."