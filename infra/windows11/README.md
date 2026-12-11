# Windows 11 VM host for Web-OS

This directory deploys a real x86-64 Windows 11 VM using the maintained
[dockur/windows](https://github.com/dockur/windows) QEMU/KVM container.
It is a remote VM backend, not a browser-side emulator. VMBox opens its browser
console in a separate tab.

## Requirements

- Linux host with KVM and TUN devices exposed to Docker.
- Hardware virtualization, including nested virtualization if this is a VPS.
- 8 GiB+ available host RAM recommended (guest configured for 6 GiB).
- 110 GiB+ free disk recommended (guest disk configured for 96 GiB).
- Docker Engine and Docker Compose v2.
- A valid Windows license for the installed edition.

A VPS provider may disable nested virtualization. The host check will fail if
`/dev/kvm` is unavailable. Do not try to work around this by running the guest
without acceleration on a small shared VPS.

## Deploy

From this directory on the Linux host:

```bash
chmod +x check-host.sh
./check-host.sh
cp .env.example .env
nano .env
docker compose up -d
docker compose logs -f windows11
```

Set a unique strong `WINDOWS_PASSWORD` in `.env`. The preflight script rejects
the untouched example password. The VM disk and state are
stored in `./windows-storage`; the shared folder is `./shared`. The compose
configuration selects the upstream `windows_secure` boot mode for the Windows
11 secure-boot/TPM setup path and enables browser audio.

The first boot downloads the Windows installer and performs automatic setup.
This can take a while. Check logs before assuming the VM has frozen.

## Connect securely

The web console is bound to 127.0.0.1:8006 and is not published to the public
network. From your own computer, create an SSH tunnel:

```bash
ssh -N -L 8006:127.0.0.1:8006 YOUR_LINUX_USER@YOUR_SERVER
```

Keep that SSH session open. In Web-OS, open VMBox, add
**Windows 11 (Remote QEMU/KVM)**, then Start it. When prompted, enter:

`http://localhost:8006`

The VMBox launcher accepts plain HTTP only for localhost; remote hosts must use
HTTPS. Do not expose port 8006 or RDP port 3389 directly to the internet. For
remote access without an SSH tunnel, use a private VPN or a TLS reverse proxy
with authentication and access controls.

## Manage the VM

```bash
docker compose ps
docker compose logs -f windows11
docker compose stop
docker compose start
docker compose down
```

Do not delete `windows-storage` if you want to keep the installed Windows VM.
Back it up while the VM is stopped. `.env` contains the guest password and
must not be committed.

## Notes

- This is the first remote-backend integration. The browser console opens in a
  separate tab; it is not yet embedded in the VMBox window.
- VMBox does not yet control the remote VM lifecycle or report its live status.
- The default container web viewer is intended mainly for setup and basic use.
  The upstream project recommends RDP for a more responsive desktop; RDP is
  intentionally not exposed by this compose file.
- The Windows installer is fetched by the upstream container. This repository
  does not redistribute Windows installation media or grant a Windows license.
