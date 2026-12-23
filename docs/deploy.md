# Deploying Gloslate

How it works: one 2 GB Lightsail server (Ubuntu 24.04, us-east-2) runs staging and production side by
side with Docker Compose. Each has its own Postgres, with nightly backups to S3 (kept 35 days). Caddy
serves HTTPS with automatic certificates. Receipts and PDFs go to private S3 buckets, email goes
through SES, and texts through SNS.

GitHub has no AWS access. It only builds the app image and stores it in GitHub's package registry
(`ghcr.io/chipmullins/tabitat-api`). The server checks that registry every 2 minutes and updates
itself (`tabitat-update`, a systemd timer).

| Piece | Where |
| --- | --- |
| The server | `infra/lightsail/setup.sh` |
| Buckets, email, DNS, budget, site-down alert | `infra/aws/tabitat.yml` (CloudFormation stack `tabitat`) |
| What runs on the server | `api/deploy/compose.yml` and `Caddyfile`, shipped inside the image |

## It can't touch Glofly

- Gloslate has its own server, buckets, access key and DNS zones. The two apps share an AWS account but
  no servers or networks.
- The server's access key can only use Gloslate's buckets, add backups, and send email and texts. Email
  and texts only work from the server's own IP.
- Shared account-wide: SES sending reputation, the SMS monthly spending cap, service quotas, and
  the bill.

## Day to day

- Every push to `main` that touches `api/` builds a new `:staging` image. staging.gloslate.app
  updates within about 2 minutes of the build finishing.
- To go live: GitHub → Actions → Release → Run workflow → "promote staging to production".
  This copies the tested staging image to `:production`, and gloslate.app updates within about 2
  minutes.
- Settings that aren't secret live in `api/deploy/staging.env` and `api/deploy/production.env`
  and ship with the image. Secrets live only on the server, in `/data/env`.

## Operations

Log in with `ssh -i KEY.pem ubuntu@<server IP>`, or the browser SSH button in Lightsail.

- Logs: `sudo docker logs -f tabitat-production-web` (or `-staging-`).
- Force an update now: `sudo systemctl start tabitat-update`.
- Rails console: `sudo docker exec -it tabitat-production-web bin/rails console`.
- Back up now: `sudo tabitat-backup`. Nightly runs log to `/var/log/tabitat-backup.log`.
- Replace the GitHub token (it only needs `read:packages`): edit the second line of `/data/env/ghcr`.
- Replace the AWS key: `cloudshell.sh key <server IP>`, then `sudo gloslate-keys` on the server, then
  recreate the web containers so they pick it up:
  `cd /opt/tabitat && sudo docker compose up -d --force-recreate production-web staging-web`.
  Delete the old key in IAM once the site works.
- **`/data/env` isn't in the backups.** It holds `SECRET_KEY_BASE` and the database passwords. Keep an
  encrypted copy somewhere safe (the command is below).

## When the site is down

`gloslate-site-check`, a small Lambda, opens the website, the API and the web app every 5 minutes. After
two misses in a row, the `gloslate-site-down` alarm sends an email, and another when it's back. Start with
the server in the Lightsail console, then `sudo docker ps`.

## Moving to a new server

This is also how to recover if the server is lost.

1. Make a Lightsail server in Ohio: Ubuntu 24.04, 2 GB, with a static IP. Open TCP 443 and UDP 443 as well
   as 80, and limit SSH to your own IP.
2. Copy `infra/lightsail/setup.sh` to it and run `sudo bash setup.sh`. Nothing starts yet.
3. Bring the settings over. On the old server, run this and pick a passphrase:
   `sudo tar cz -C /data/env . | openssl enc -aes-256-cbc -pbkdf2 -salt -a; echo END`.
   On the new one, run `sudo gloslate-import` and paste the block.
4. In CloudShell, run `bash cloudshell.sh key NEW_IP`, then `sudo gloslate-keys` on the new server.
5. Stop the old server: turn off `tabitat-update.timer`, stop both web containers, then run
   `sudo tabitat-backup` one last time. **Two running servers would both send reminders.**
6. In CloudShell, run `bash cloudshell.sh backup` for a 10-minute download link, then
   `sudo gloslate-restore "LINK"` on the new server. Compare the counts with the old database.
7. Run `sudo gloslate-golive`. When it asks, run `bash cloudshell.sh dns OLD_IP NEW_IP` in CloudShell.
8. Update the CloudFormation stack with the new `SiteIp`, so the template matches.

`gloslate-restore` refuses to run on a server that's live, so it can't replace the production database.

## Setting up the AWS side from scratch

CloudFormation → Create stack → upload `infra/aws/tabitat.yml`, name it `tabitat`, and fill in AlertEmail
and SiteIp. Put the name servers from the Outputs tab in at GoDaddy, and confirm the "AWS Notification"
email or the alerts won't arrive. Then request SES production access, and in SNS register a toll-free
number, raise the monthly SMS limit and leave the sandbox.
