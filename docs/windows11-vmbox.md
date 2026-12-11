# Windows 11 VMBox support plan

## Current state

- VMBox's primary engine is v86, which emulates a 32-bit x86 PC.
- The custom-image wizard detects many x64 ISO labels and warns that they will not boot.
- Ubuntu 24.04 runs in a separate container2wasm path. That path is a Linux userspace runtime, not a PC emulator, and cannot boot Windows.
- There is no working Windows 11 VM template today. Do not advertise one or silently map a Windows 11 ISO to v86.

## Required implementation

1. Add a separate x86-64 system-emulation backend. Evaluate a maintained QEMU WebAssembly build before selecting a fork or compiling a new one.
2. Bundle or load UEFI firmware and implement a virtual machine configuration for x86-64 CPU, RAM, VGA, keyboard, mouse, SATA/NVMe or virtio storage, and networking.
3. Provide a virtual TPM 2.0 and UEFI Secure Boot path, or clearly document any Windows Setup compatibility workaround. Do not silently bypass security requirements.
4. Define a persistent virtual disk format and safe save/restore behavior. v86 snapshots cannot be reused as QEMU state.
5. Isolate the emulator in a worker where supported. Add COOP/COEP headers only after checking effects on the rest of Web-OS and all third-party assets.
6. Add a setup wizard for a user-supplied Windows 11 ISO and a blank virtual disk. Do not redistribute Microsoft's installer or license.
7. Add tests for UEFI boot, Windows installer boot, installation to disk, cold reboot, keyboard/mouse, display resizing, disk persistence, and networking.
8. Keep the existing v86 engine for lightweight 32-bit guests. Backend selection must be per VM and stored in VM metadata.

## Acceptance criteria

Windows 11 is supported only when a user can create a VM, boot a legitimate installer, complete setup, shut down, cold-boot from the installed disk, use keyboard/mouse/display, and retain files across browser restarts. An ISO merely opening or an installer splash screen is not sufficient.

## Deployment decision

For browser-only hosting, a QEMU-WASM backend is experimental and likely slow. For a usable Windows 11 experience, prefer a remote QEMU/KVM host with hardware virtualization and a browser console such as noVNC or an equivalent WebRTC console. This requires operator-managed compute, storage, networking, authentication, and a valid Windows license.

## Browser-emulator feasibility check (December 2026)

The QEMU-Wasm project can emulate x86-64 guests in a browser, but its published sample is a terminal-oriented Linux demonstration, not a ready-made Windows desktop VM. It requires a separately built Emscripten/QEMU bundle, substantial browser memory, and cross-origin isolation for threaded builds. It does not by itself establish Windows 11 compatibility, UEFI, TPM 2.0, Secure Boot, a graphical display stack, or usable performance.

References:
- https://github.com/ktock/qemu-wasm
- https://github.com/ktock/qemu-wasm-sample
- https://ktock.github.io/qemu-wasm-demo/

Therefore the selected implementation direction remains a separate QEMU/KVM x86-64 backend hosted on a machine with hardware virtualization, exposed through an authenticated browser console. This fits a practical Windows 11 desktop better than claiming the terminal-only QEMU-Wasm sample is a complete Windows VM. The backend must be deployed separately from Vercel serverless functions.

### Current code guard

The custom-image wizard now detects Windows 11 by filename or ISO label and refuses to create a v86 VM for it. This is intentional: a clear incompatibility message is preferable to a VM that silently fails to boot. This guard is not Windows 11 support.

### Remaining implementation gates

- [ ] Provision a dedicated QEMU/KVM host (or provide a user-configurable endpoint).
- [ ] Add authenticated VM lifecycle APIs and per-user disk isolation.
- [ ] Add UEFI firmware, virtual TPM 2.0, and Secure Boot configuration.
- [ ] Add a browser console with keyboard, pointer, resize, and clipboard support.
- [ ] Add persistent disk creation, install media selection, and cold-boot tests.
- [ ] Validate Windows 11 installation and activation with a user-provided licensed ISO.


## Remote QEMU/KVM deployment now available

The repository now contains `infra/windows11/` with a Dockur Windows Compose
deployment, a host preflight script, and setup instructions. VMBox has a
**Windows 11 (Remote QEMU/KVM)** entry. It asks for a secured endpoint and opens
the remote browser console. The recommended setup binds the console to
localhost and uses an SSH tunnel; public HTTP endpoints are rejected by the
launcher.

This is a usable connection path once the host is deployed, but it is not yet
a fully embedded or lifecycle-managed VMBox backend. VMBox currently cannot
start, stop, pause, inspect, or report status for the remote VM. The remote
container owns the persistent disk and Windows installation.

Updated gates:
- [x] Provide a reproducible remote QEMU/KVM host deployment.
- [x] Add a VMBox machine entry that connects to a configured remote console.
- [x] Keep the console private by default and document SSH tunneling.
- [ ] Deploy on a real KVM-capable host and verify Windows 11 installation.
- [ ] Embed the console and add authenticated remote lifecycle/status APIs.
- [ ] Validate cold boot, disk persistence, keyboard/mouse, networking, and licensed activation.
