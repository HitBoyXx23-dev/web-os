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
