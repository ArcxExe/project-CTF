#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

is_positive_int() {
    [[ "$1" =~ ^[0-9]+$ ]] && (( "$1" > 0 ))
}

run_host() {
    local out_dir="${OUT_DIR:-${PWD}/arch-vm-data}"
    local disk_size_mb="${DISK_SIZE_MB:-768}"
    local memory_size_mb="${MEMORY_SIZE_MB:-256}"
    local kernel_pkg="${KERNEL_PKG:-linux-lts}"
    local builder_image="${BUILDER_IMAGE:-ctf-arch-vm-builder}"

    if ! is_positive_int "${disk_size_mb}"; then
        echo "ERROR: DISK_SIZE_MB must be a positive integer (got '${disk_size_mb}')" >&2
        exit 1
    fi
    if ! is_positive_int "${memory_size_mb}"; then
        echo "ERROR: MEMORY_SIZE_MB must be a positive integer (got '${memory_size_mb}')" >&2
        exit 1
    fi
    if ! command -v docker >/dev/null 2>&1; then
        echo "ERROR: docker is required to build the Arch Linux 32 image." >&2
        exit 1
    fi

    echo "==> Building builder image: ${builder_image}"
    docker build -t "${builder_image}" "${SCRIPT_DIR}"

    mkdir -p "${out_dir}"
    local out_dir_abs
    out_dir_abs="$(cd "${out_dir}" && pwd)"

    echo "==> Generating Arch Linux 32 VM image in ${out_dir_abs} (disk=${disk_size_mb}MB, ram=${memory_size_mb}MB, kernel=${kernel_pkg})"
    docker run --rm \
        -e "DISK_SIZE_MB=${disk_size_mb}" \
        -e "MEMORY_SIZE_MB=${memory_size_mb}" \
        -e "KERNEL_PKG=${kernel_pkg}" \
        -e "HOST_UID=$(id -u)" \
        -e "HOST_GID=$(id -g)" \
        -v "${out_dir_abs}:/out" \
        "${builder_image}"

    echo "==> Done! Artifacts:"
    ls -lh "${out_dir_abs}"
}

run_inside_container() {
    local out_dir="/out"
    local disk_size_mb="${DISK_SIZE_MB:-768}"
    local memory_size_mb="${MEMORY_SIZE_MB:-256}"
    local kernel_pkg="${KERNEL_PKG:-linux-lts}"
    local overlay_dir="/overlay"
    local bios_dir="/opt/v86-bios"
    local work_dir="/tmp/arch-vm-work"
    local rootfs="${work_dir}/rootfs"
    local bootstrap_root="${work_dir}/bootstrap-root"
    local gpg_dir="${work_dir}/gnupg"
    local cache_dir="${work_dir}/pkg-cache"
    local cmdline="root=/dev/sda rw rootfstype=ext4 rootwait console=ttyS0 init=/sbin/init-arch-ctf loglevel=3 net.ifnames=0"

    if ! is_positive_int "${disk_size_mb}"; then
        echo "ERROR: DISK_SIZE_MB must be a positive integer (got '${disk_size_mb}')" >&2
        exit 1
    fi
    if ! is_positive_int "${memory_size_mb}"; then
        echo "ERROR: MEMORY_SIZE_MB must be a positive integer (got '${memory_size_mb}')" >&2
        exit 1
    fi

    CLEANUP_WORK_DIR="${work_dir}"
    CLEANUP_GPG_DIR="${gpg_dir}"
    CLEANUP_TMP_IMG="${out_dir}/.arch.img.tmp"
    local tmp_img="${CLEANUP_TMP_IMG}"

    cleanup() {
        if command -v gpgconf >/dev/null 2>&1 && [[ -n "${CLEANUP_GPG_DIR:-}" && -d "${CLEANUP_GPG_DIR}" ]]; then
            gpgconf --homedir "${CLEANUP_GPG_DIR}" --kill all 2>/dev/null || true
        fi
        if [[ -n "${CLEANUP_TMP_IMG:-}" ]]; then
            rm -f "${CLEANUP_TMP_IMG}"
        fi
        if [[ -n "${CLEANUP_WORK_DIR:-}" ]]; then
            rm -rf "${CLEANUP_WORK_DIR}"
        fi
    }
    trap cleanup EXIT

    rm -rf "${work_dir}"
    rm -f "${tmp_img}"
    mkdir -p "${out_dir}" "${rootfs}" "${bootstrap_root}" "${gpg_dir}" "${cache_dir}" \
        "${rootfs}/var/lib/pacman" "${rootfs}/etc/pacman.d" \
        "${rootfs}/proc" "${rootfs}/sys" "${rootfs}/dev" "${rootfs}/dev/pts" \
        "${rootfs}/run" "${rootfs}/tmp"
    chmod 1777 "${rootfs}/tmp"

    cp "${overlay_dir}/etc/pacman.d/mirrorlist" "${work_dir}/mirrorlist"

    # Bootstrap archlinux32-keyring so signature verification works cleanly on x86_64 builder host.
    cat > "${work_dir}/pacman-bootstrap.conf" <<EOF
[options]
Architecture = i686
DBPath = ${bootstrap_root}/var/lib/pacman
CacheDir = ${cache_dir}
LogFile = ${work_dir}/pacman-bootstrap.log
SigLevel = Never

[core]
Include = ${work_dir}/mirrorlist

[extra]
Include = ${work_dir}/mirrorlist

[community]
Include = ${work_dir}/mirrorlist
EOF

    mkdir -p "${bootstrap_root}/var/lib/pacman"
    echo "==> Bootstrapping archlinux32-keyring..."
    pacman --config "${work_dir}/pacman-bootstrap.conf" \
        --root "${bootstrap_root}" \
        --noscriptlet \
        --noconfirm -Sy archlinux32-keyring

    local keyring_src="${bootstrap_root}/usr/share/pacman/keyrings"
    if [[ ! -d "${keyring_src}" ]]; then
        echo "ERROR: archlinux32 keyring directory not found at ${keyring_src}" >&2
        exit 1
    fi

    echo "==> Initializing isolated pacman GPG keyring for Arch Linux 32..."
    pacman-key --gpgdir "${gpg_dir}" --init
    pacman-key --gpgdir "${gpg_dir}" --populate-from "${keyring_src}" archlinux32

    cat > "${work_dir}/pacman-i686.conf" <<EOF
[options]
HoldPkg = pacman glibc
Architecture = i686
DBPath = ${rootfs}/var/lib/pacman
CacheDir = ${cache_dir}
GPGDir = ${gpg_dir}
LogFile = ${work_dir}/pacman-i686.log
SigLevel = Required DatabaseOptional
LocalFileSigLevel = Optional

[core]
Include = ${work_dir}/mirrorlist

[extra]
Include = ${work_dir}/mirrorlist

[community]
Include = ${work_dir}/mirrorlist
EOF

    # Verify requested kernel package exists; fall back between linux-lts and linux if needed.
    pacman --config "${work_dir}/pacman-i686.conf" --root "${rootfs}" --noconfirm -Sy
    if ! pacman --config "${work_dir}/pacman-i686.conf" -Si "${kernel_pkg}" >/dev/null 2>&1; then
        if [[ "${kernel_pkg}" == "linux-lts" ]] && pacman --config "${work_dir}/pacman-i686.conf" -Si linux >/dev/null 2>&1; then
            echo "WARN: Package 'linux-lts' unavailable; falling back to 'linux'" >&2
            kernel_pkg="linux"
        else
            echo "ERROR: Kernel package '${kernel_pkg}' not found in Arch Linux 32 repositories." >&2
            exit 1
        fi
    fi

    local packages=(
        base
        pacman
        archlinux32-keyring
        "${kernel_pkg}"
        mkinitcpio
        dhcpcd
        iproute2
        curl
        ca-certificates
        nano
        vim
        bash
        procps-ng
        which
    )

    echo "==> Installing Arch Linux 32 packages into rootfs (${packages[*]})..."
    pacman --config "${work_dir}/pacman-i686.conf" \
        --root "${rootfs}" \
        --noconfirm -S --needed "${packages[@]}"

    echo "==> Applying rootfs overlay..."
    cp -a "${overlay_dir}/." "${rootfs}/"
    chmod 0755 "${rootfs}/sbin/init-arch-ctf"
    chmod 0644 "${rootfs}/etc/profile.d/arch-ctf.sh" "${rootfs}/etc/motd" \
        "${rootfs}/etc/pacman.conf" "${rootfs}/etc/pacman.d/mirrorlist"

    echo "arch-ctf" > "${rootfs}/etc/hostname"
    cat > "${rootfs}/etc/fstab" <<'EOF'
# Static filesystem table for v86 Arch Linux 32 VM
/dev/sda  /  ext4  rw,noatime  0 1
EOF

    mkdir -p "${rootfs}/var/lib/dhcpcd"

    # Guard against any scriptlet writing a regular file to /dev/null when /dev is unmounted.
    if [[ -e "${rootfs}/dev/null" && ! -c "${rootfs}/dev/null" ]]; then
        echo "WARN: Removing non-character-device ${rootfs}/dev/null created during package install" >&2
        rm -f "${rootfs}/dev/null"
    fi

    # Locate installed kernel and modules version inside rootfs.
    local vmlinuz_src
    vmlinuz_src="$(find "${rootfs}/boot" -maxdepth 1 -type f -name 'vmlinuz-*' | sort | head -n 1)"
    if [[ -z "${vmlinuz_src}" ]]; then
        echo "ERROR: No vmlinuz-* found in ${rootfs}/boot" >&2
        exit 1
    fi

    local kver
    kver="$(find "${rootfs}/usr/lib/modules" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | head -n 1)"
    if [[ -z "${kver}" ]]; then
        echo "ERROR: No kernel modules directory found in ${rootfs}/usr/lib/modules" >&2
        exit 1
    fi

    echo "==> Copying kernel (${vmlinuz_src}) and building initramfs (kver=${kver})..."
    cp "${vmlinuz_src}" "${out_dir}/vmlinuz"

    # Build a hardware-agnostic i686 initramfs inside the target rootfs (without 'autodetect')
    # so IDE/virtio/ext4 drivers required by v86 are included without mixing host x86_64 binaries.
    cat > "${rootfs}/etc/mkinitcpio-v86.conf" <<'EOF'
MODULES=()
BINARIES=()
FILES=()
HOOKS=(base udev modconf block filesystems)
COMPRESSION="gzip"
EOF

    if chroot "${rootfs}" /usr/bin/mkinitcpio \
        --config /etc/mkinitcpio-v86.conf \
        --kernel "${kver}" \
        --generate /boot/initramfs-v86.img; then
        cp "${rootfs}/boot/initramfs-v86.img" "${out_dir}/initramfs.img"
        rm -f "${rootfs}/boot/initramfs-v86.img"
    else
        local fallback_initrd
        fallback_initrd="$(find "${rootfs}/boot" -maxdepth 1 -type f -name 'initramfs-*-fallback.img' | sort | head -n 1)"
        if [[ -z "${fallback_initrd}" ]]; then
            fallback_initrd="$(find "${rootfs}/boot" -maxdepth 1 -type f -name 'initramfs-*.img' | sort | head -n 1)"
        fi
        if [[ -z "${fallback_initrd}" ]]; then
            echo "ERROR: Failed to generate i686 initramfs via chroot mkinitcpio (ensure host kernel supports IA32 emulation) and no prebuilt initramfs-*.img found in ${rootfs}/boot" >&2
            exit 1
        fi
        echo "WARN: chroot mkinitcpio failed; using prebuilt initramfs ${fallback_initrd}" >&2
        cp "${fallback_initrd}" "${out_dir}/initramfs.img"
    fi

    # Remove duplicate kernel/initramfs from /boot inside rootfs (v86 boots /out/vmlinuz and /out/initramfs.img directly).
    rm -f "${rootfs}/boot"/vmlinuz-* "${rootfs}/boot"/initramfs-*.img

    # Re-check /dev/null after chroot mkinitcpio in unprivileged builds without pseudo-fs mounts.
    if [[ -e "${rootfs}/dev/null" && ! -c "${rootfs}/dev/null" ]]; then
        echo "WARN: Removing non-character-device ${rootfs}/dev/null created during initramfs build" >&2
        rm -f "${rootfs}/dev/null"
    fi

    # Populate guest /etc/pacman.d/gnupg so pacman -Sy / -S verifies signatures inside v86.
    # This shared ephemeral local master key is used only for throwaway browser VM instances.
    echo "==> Populating guest /etc/pacman.d/gnupg..."
    if command -v gpgconf >/dev/null 2>&1; then
        gpgconf --homedir "${gpg_dir}" --kill all 2>/dev/null || true
    fi
    rm -rf "${rootfs}/etc/pacman.d/gnupg"
    cp -a "${gpg_dir}" "${rootfs}/etc/pacman.d/gnupg"
    rm -f "${rootfs}/etc/pacman.d/gnupg"/S.* "${rootfs}/etc/pacman.d/gnupg"/*.lock
    chmod 700 "${rootfs}/etc/pacman.d/gnupg"

    echo "==> Copying v86 BIOS ROMs..."
    cp "${bios_dir}/seabios.bin" "${out_dir}/seabios.bin"
    cp "${bios_dir}/vgabios.bin" "${out_dir}/vgabios.bin"
    if [[ -r "${bios_dir}/SOURCE" ]]; then
        echo "    BIOS source: $(cat "${bios_dir}/SOURCE")"
    fi

    # Keep rootfs clean before packing into ext4 image.
    rm -rf "${rootfs}/var/cache/pacman/pkg/"* "${rootfs}/var/log/pacman.log"

    echo "==> Creating raw ext4 disk image (${disk_size_mb}MB) with mke2fs -t ext4 -m 0 -d..."
    rm -f "${tmp_img}"
    truncate -s "${disk_size_mb}M" "${tmp_img}"
    mke2fs -t ext4 -m 0 -F -L arch-ctf -d "${rootfs}" "${tmp_img}"
    mv -f "${tmp_img}" "${out_dir}/arch.img"

    local disk_size_bytes
    disk_size_bytes="$(stat -c '%s' "${out_dir}/arch.img")"
    local built_at
    built_at="$(date -u +'%Y-%m-%dT%H:%M:%SZ')"
    local built_day
    built_day="$(date -u +'%Y%m%d')"
    local artifact_hash
    artifact_hash="$(sha256sum "${out_dir}/arch.img" "${out_dir}/vmlinuz" "${out_dir}/initramfs.img" "${out_dir}/seabios.bin" "${out_dir}/vgabios.bin" | sha256sum | cut -c1-12)"
    local image_version="arch32-${built_day}-${artifact_hash}"

    echo "==> Writing manifest.json (imageVersion=${image_version})..."
    jq -n \
        --arg imageVersion "${image_version}" \
        --arg builtAt "${built_at}" \
        --argjson diskSizeBytes "${disk_size_bytes}" \
        --argjson memorySizeMb "${memory_size_mb}" \
        --arg kernelUrl "/arch-vm/vmlinuz" \
        --arg initrdUrl "/arch-vm/initramfs.img" \
        --arg diskUrl "/arch-vm/arch.img" \
        --arg cmdline "${cmdline}" \
        --arg biosUrl "/arch-vm/seabios.bin" \
        --arg vgaBiosUrl "/arch-vm/vgabios.bin" \
        '{
            imageVersion: $imageVersion,
            builtAt: $builtAt,
            diskSizeBytes: $diskSizeBytes,
            memorySizeMb: $memorySizeMb,
            kernelUrl: $kernelUrl,
            initrdUrl: $initrdUrl,
            diskUrl: $diskUrl,
            cmdline: $cmdline,
            biosUrl: $biosUrl,
            vgaBiosUrl: $vgaBiosUrl
        }' > "${out_dir}/manifest.json"

    if [[ -n "${HOST_UID:-}" && -n "${HOST_GID:-}" ]]; then
        chown "${HOST_UID}:${HOST_GID}" \
            "${out_dir}/arch.img" \
            "${out_dir}/vmlinuz" \
            "${out_dir}/initramfs.img" \
            "${out_dir}/seabios.bin" \
            "${out_dir}/vgabios.bin" \
            "${out_dir}/manifest.json"
    fi
}

case "${1:-}" in
    --inside-container)
        run_inside_container
        ;;
    "" )
        run_host
        ;;
    *)
        echo "Usage: $0 [--inside-container]" >&2
        exit 1
        ;;
esac
