# Running Aarushi on Android with Termux

Two ways to run it. The **single file** is the quick route; the **project
folder** is what to use if you want me to drive it remotely.

Everything is on Google Drive, set to "anyone with the link":

| file | link |
|---|---|
| `aarushi.html` — one self-contained file | https://drive.google.com/file/d/1w2sahjaKvwDNUq31g5IRSxjwr-PHNHQ3/view |
| `aarushi-3d.zip` — the whole project | https://drive.google.com/file/d/17rKZFTnlscMC1Zg2PBdGzr2fxhrrVxgx/view |

---

## 1. Quick route — the single file, no server

Open the link in the Drive app on the phone, download it, then:

```bash
termux-open-url ~/storage/downloads/aarushi.html
```

Chrome opens it straight from `file://`. Three.js is inlined in that file, so
there is nothing else to fetch. Everything works: orbit, zoom, gaze, blinking,
the hair/tee/light/view buttons.

---

## 2. Full route — serve it and let me connect

### 2a. One command

Paste this into Termux and press enter:

```bash
pkg install -y python unzip curl openssh && termux-setup-storage && \
curl -L -o $HOME/a.zip "https://drive.google.com/uc?export=download&id=17rKZFTnlscMC1Zg2PBdGzr2fxhrrVxgx" && \
unzip -oq $HOME/a.zip -d $HOME/aarushi && cd $HOME/aarushi && \
(python -m http.server 8123 --bind 127.0.0.1 &) && \
sleep 2 && termux-open-url http://127.0.0.1:8123/index.html
```

`termux-setup-storage` asks for permission once — tap **ALLOW**. After that
Chrome opens the scene on the phone.

### 2b. Open a tunnel so I can connect

I run in a cloud sandbox, so I cannot see your phone's `127.0.0.1`. A tunnel
gives the page a public URL that I can open and drive.

**Option A — cloudflared** (real HTTPS, no account, most reliable):

```bash
# fetch the binary for your phone's architecture
case "$(uname -m)" in
  arm64*|aarch64*) A=arm64 ;;
  armv7*)          A=arm ;;
  *)               A=amd64 ;;
esac
curl -L -o $PREFIX/bin/cloudflared \
  "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$A"
chmod +x $PREFIX/bin/cloudflared

cloudflared tunnel --url http://localhost:8123
```

It prints something like:

```
https://random-words-here.trycloudflare.com
```

**Option B — localhost.run** (nothing to install):

```bash
ssh -R 80:localhost:8123 nokey@localhost.run
```

It prints `https://<something>.localhost.run`.

Either way: **paste that URL into the chat.** I will then open it, take
screenshots of the real phone rendering, measure the actual frame rate on the
device, and drive the controls.

Keep the Termux session alive — closing it kills the tunnel. `Ctrl+C` stops
everything.

---

## 3. Notes

* The tunnel is open to the internet while it runs. The page is a static scene
  with no data in it, but the URL is public, so stop the tunnel when you are
  done.
* If the scene runs slowly on the phone, that is the app doing its job: it
  drops the render resolution first and then shadows when the frame rate falls
  below 34 fps.
* Termux's `python` is Python 3. `python -m http.server` is all that is
  needed; no pip packages are required.
* `run-termux.sh` inside the zip does all of the above in one go if you
  prefer a script over a long command:
  `bash $HOME/aarushi/run-termux.sh`
