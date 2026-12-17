# DuckDuckGo relay

A Cloudflare Worker cannot speak Tor, and duckduckgo shows a captcha to
datacenter addresses, so web results come through this relay. It runs `curl`
over a local Tor and returns the html of one search, nothing else.

Needs: `tor`, `curl`, node >= 18 (or bun). It listens on 127.0.0.1 only.

## 1. Tor

```bash
sudo apt install tor curl           # or your distro's package
sudo systemctl enable --now tor     # SOCKS on 127.0.0.1:9050
```

## 2. The relay

```bash
sudo mkdir -p /opt/metasearch && sudo cp -r relay /opt/metasearch/
echo "RELAY_SECRET=$(openssl rand -hex 24)" | sudo tee /etc/ddg-relay.env
sudo chmod 600 /etc/ddg-relay.env
sudo cp relay/ddg-relay.service /etc/systemd/system/
sudo systemctl enable --now ddg-relay
```

Check it (use the secret from `/etc/ddg-relay.env`):

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8788/ddg \
  -H "x-relay-secret: <secret>" -d '{"query":"rust programming language"}'   # 200
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8788/ddg \
  -H "x-relay-secret: wrong" -d '{"query":"x"}'                              # 401
```

## 3. Make it reachable by the Worker (no open port)

Cloudflare Tunnel keeps the relay private and gives it https:

```bash
cloudflared tunnel login
cloudflared tunnel create ddg-relay
cloudflared tunnel route dns ddg-relay ddg-relay.example.com
# ~/.cloudflared/config.yml:
#   tunnel: ddg-relay
#   credentials-file: /home/<you>/.cloudflared/<tunnel-id>.json
#   ingress:
#     - hostname: ddg-relay.example.com
#       service: http://127.0.0.1:8788
#     - service: http_status:404
sudo cloudflared service install
```

## 4. Tell the Worker

```bash
wrangler secret put DDG_RELAY_URL      # https://ddg-relay.example.com/ddg
wrangler secret put DDG_RELAY_SECRET   # the RELAY_SECRET value
```

Without both secrets the duckduckgo engine stays off. If the relay is down the
aggregate skips it and the response lists it under `engines_failed`.

## Things that matter

- The relay sends only `q`. Adding `l=us-en` (as other scrapers do) got every
  request a captcha even from Tor exits.
- Only page 0 is supported; later pages come from the other engines.
- If results stop appearing, look at `journalctl -u ddg-relay` and run the
  curl check above. A 502 means three Tor exits in a row failed or were
  challenged.
