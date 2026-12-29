#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

is_positive_int() {
    [[ "$1" =~ ^[0-9]+$ ]] && (( 10#$1 > 0 ))
}

build_slim_initramfs() {
    local rootfs="$1"
    local kver="$2"
    local out_path="$3"
    local initrd_dir="$4"
    local mod_dir="${rootfs}/usr/lib/modules/${kver}"
    local dep_file="${mod_dir}/modules.dep"

    local busybox_bin=""
    for candidate in "${rootfs}/usr/lib/initcpio/busybox" "${rootfs}/usr/bin/busybox"; do
        if [[ -x "${candidate}" ]]; then
            busybox_bin="${candidate}"
            break
        fi
    done
    if [[ -z "${busybox_bin}" ]]; then
        echo "ERROR: i686 busybox not found in ${rootfs} (expected mkinitcpio-busybox)" >&2
        exit 1
    fi

    if ! command -v readelf >/dev/null 2>&1; then
        echo "ERROR: readelf (binutils) is required to bundle initramfs shared libraries" >&2
        exit 1
    fi

    rm -rf "${initrd_dir}"
    mkdir -p "${initrd_dir}/bin" "${initrd_dir}/sbin" "${initrd_dir}/usr/bin" "${initrd_dir}/usr/lib" \
        "${initrd_dir}/modules" "${initrd_dir}/proc" "${initrd_dir}/sys" "${initrd_dir}/dev" "${initrd_dir}/newroot"
    ln -sfn usr/lib "${initrd_dir}/lib"

    declare -A copied_libs=()
    copy_elf_with_deps() {
        local elf_path="$1"
        local interp
        interp="$(LC_ALL=C readelf -l "${elf_path}" 2>/dev/null | sed -n 's/.*Requesting program interpreter: \([^]]*\).*/\1/p' | head -n 1)"
        if [[ -n "${interp}" ]]; then
            local interp_name
            interp_name="$(basename "${interp}")"
            if [[ -z "${copied_libs[${interp_name}]:-}" ]]; then
                local interp_src=""
                local cand
                for cand in "${rootfs}${interp}" "${rootfs}/usr/lib/${interp_name}" "${rootfs}/lib/${interp_name}"; do
                    if [[ -e "${cand}" ]]; then
                        interp_src="${cand}"
                        break
                    fi
                done
                if [[ -z "${interp_src}" ]]; then
                    echo "ERROR: ELF interpreter '${interp}' required by ${elf_path} not found in ${rootfs}" >&2
                    exit 1
                fi
                copied_libs["${interp_name}"]=1
                cp -L "${interp_src}" "${initrd_dir}/usr/lib/${interp_name}"
                chmod 0755 "${initrd_dir}/usr/lib/${interp_name}"
                copy_elf_with_deps "${initrd_dir}/usr/lib/${interp_name}"
            fi
        fi

        local lib_name
        while IFS= read -r lib_name; do
            [[ -z "${lib_name}" ]] && continue
            if [[ -n "${copied_libs[${lib_name}]:-}" ]]; then
                continue
            fi
            local lib_src=""
            local cand
            for cand in "${rootfs}/usr/lib/${lib_name}" "${rootfs}/lib/${lib_name}" "${rootfs}/usr/lib32/${lib_name}"; do
                if [[ -e "${cand}" ]]; then
                    lib_src="${cand}"
                    break
                fi
            done
            if [[ -z "${lib_src}" ]]; then
                echo "ERROR: Shared library '${lib_name}' required by ${elf_path} not found in ${rootfs}" >&2
                exit 1
            fi
            copied_libs["${lib_name}"]=1
            cp -L "${lib_src}" "${initrd_dir}/usr/lib/${lib_name}"
            chmod 0755 "${initrd_dir}/usr/lib/${lib_name}"
            copy_elf_with_deps "${initrd_dir}/usr/lib/${lib_name}"
        done < <(LC_ALL=C readelf -d "${elf_path}" 2>/dev/null | sed -n 's/.*(NEEDED).*Shared library: \[\([^]]*\)\].*/\1/p')
    }

    cp -L "${busybox_bin}" "${initrd_dir}/bin/busybox"
    chmod 0755 "${initrd_dir}/bin/busybox"
    copy_elf_with_deps "${initrd_dir}/bin/busybox"
    for applet in sh ash mkdir mknod sleep cat ls echo test true false; do
        ln -sf busybox "${initrd_dir}/bin/${applet}"
    done

    # Arch Linux's mkinitcpio-busybox is dynamically linked and omits mount, insmod,
    # and switch_root; copy util-linux tools and kmod just like mkinitcpio's base hook.
    local tool
    for tool in mount umount switch_root kmod; do
        local tool_src="${rootfs}/usr/bin/${tool}"
        if [[ ! -x "${tool_src}" ]]; then
            echo "ERROR: Required initramfs binary not found in ${rootfs}: /usr/bin/${tool}" >&2
            exit 1
        fi
        cp -L "${tool_src}" "${initrd_dir}/bin/${tool}"
        chmod 0755 "${initrd_dir}/bin/${tool}"
        copy_elf_with_deps "${initrd_dir}/bin/${tool}"
    done
    ln -sf kmod "${initrd_dir}/bin/insmod"
    ln -sf ../bin/kmod "${initrd_dir}/sbin/insmod"
    echo "    Bundled ${#copied_libs[@]} shared library file(s) for initramfs binaries"

    local wanted_mods=(
        crc16
        crc32c_generic
        crc32c-intel
        jbd2
        mbcache
        ext4
        scsi_common
        scsi_mod
        sd_mod
        libata
        ata_piix
        ata_generic
        pata_legacy
        virtio
        virtio_ring
        virtio_pci_modern_dev
        virtio_pci_legacy_dev
        virtio_pci
        virtio_blk
        failover
        net_failover
        virtio_net
        8390
        ne2k-pci
    )

    declare -A dep_path=()
    declare -A dep_list=()
    if [[ -f "${dep_file}" ]]; then
        while IFS= read -r line; do
            [[ -z "${line}" ]] && continue
            local lhs="${line%%:*}"
            local rhs="${line#*:}"
            rhs="${rhs# }"
            local base
            base="$(basename "${lhs}")"
            base="${base%%.ko*}"
            dep_path["${base}"]="${lhs}"
            dep_list["${base}"]="${rhs}"
        done < "${dep_file}"
    else
        echo "WARN: modules.dep not found at ${dep_file}; assuming required drivers are built into kernel" >&2
    fi

    declare -A visited=()
    local -a ordered_paths=()
    add_mod_recursive() {
        local mod_key="$1"
        local norm_key="${mod_key//-/_}"
        local lookup=""
        if [[ -n "${dep_path[${mod_key}]:-}" ]]; then
            lookup="${mod_key}"
        elif [[ -n "${dep_path[${norm_key}]:-}" ]]; then
            lookup="${norm_key}"
        else
            local alt_key="${mod_key//_/-}"
            if [[ -n "${dep_path[${alt_key}]:-}" ]]; then
                lookup="${alt_key}"
            else
                return 0
            fi
        fi
        if [[ -n "${visited[${lookup}]:-}" ]]; then
            return 0
        fi
        visited["${lookup}"]=1
        local deps="${dep_list[${lookup}]:-}"
        local d
        for d in ${deps}; do
            local db
            db="$(basename "${d}")"
            db="${db%%.ko*}"
            add_mod_recursive "${db}"
        done
        ordered_paths+=("${dep_path[${lookup}]}")
    }

    local m
    for m in "${wanted_mods[@]}"; do
        add_mod_recursive "${m}"
    done

    local idx=0
    local rel_path
    for rel_path in "${ordered_paths[@]}"; do
        local src="${mod_dir}/${rel_path}"
        [[ -f "${src}" ]] || continue
        local mod_name
        mod_name="$(basename "${rel_path}")"
        mod_name="${mod_name%%.ko*}"
        local dst
        printf -v dst '%s/modules/%03d-%s.ko' "${initrd_dir}" "${idx}" "${mod_name}"
        case "${src}" in
            *.ko.zst) zstd -q -d -c "${src}" > "${dst}" ;;
            *.ko.xz)  xz -d -c "${src}" > "${dst}" ;;
            *.ko.gz)  gzip -d -c "${src}" > "${dst}" ;;
            *.ko)     cp "${src}" "${dst}" ;;
            *)        continue ;;
        esac
        idx=$((idx + 1))
    done
    echo "    Packed ${idx} decompressed kernel module(s) into initramfs"

    cat > "${initrd_dir}/init" <<'EOF'
#!/bin/busybox sh
export PATH=/bin:/sbin

/bin/mount -t proc proc /proc
/bin/mount -t sysfs sysfs /sys
/bin/mount -t devtmpfs devtmpfs /dev

echo -e "\033[1;36m::\033[0m Loading v86 boot modules..."
for mod in /modules/*.ko; do
    [ -f "$mod" ] || continue
    /bin/insmod "$mod" 2>/dev/null || true
done

ROOT_DEV=""
for arg in $(/bin/busybox cat /proc/cmdline); do
    case "$arg" in
        root=*) ROOT_DEV="${arg#root=}" ;;
    esac
done
[ -n "$ROOT_DEV" ] || ROOT_DEV="/dev/sda"

echo -e "\033[1;36m::\033[0m Waiting for root device ${ROOT_DEV}..."
i=0
while [ ! -b "$ROOT_DEV" ] && [ "$i" -lt 100 ]; do
    /bin/busybox sleep 0.1
    i=$((i + 1))
done

if [ ! -b "$ROOT_DEV" ]; then
    echo -e "\033[1;31m[FAILED]\033[0m Root device ${ROOT_DEV} not found. Dropping to rescue shell."
    exec /bin/busybox sh
fi

if ! /bin/mount -t ext4 -o rw,noatime "$ROOT_DEV" /newroot; then
    echo -e "\033[1;31m[FAILED]\033[0m Could not mount ${ROOT_DEV} as ext4. Dropping to rescue shell."
    exec /bin/busybox sh
fi

/bin/umount /proc 2>/dev/null || true
/bin/umount /sys 2>/dev/null || true
exec /bin/switch_root /newroot /sbin/init-arch-ctf
EOF
    chmod 0755 "${initrd_dir}/init"

    (
        cd "${initrd_dir}"
        find . -print0 | cpio --null -o -H newc --quiet | gzip -9 > "${out_path}"
    )
    rm -rf "${initrd_dir}"
}

run_host() {
    local out_dir="${OUT_DIR:-${PWD}/arch-vm-data}"
    local disk_size_mb="${DISK_SIZE_MB:-1024}"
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
        -v "ctf-arch-vm-pkgcache:/var/cache/arch-vm-pkgcache" \
        -v "${out_dir_abs}:/out" \
        "${builder_image}"

    echo "==> Done! Artifacts:"
    ls -lh "${out_dir_abs}"
}

run_inside_container() {
    local out_dir="/out"
    local disk_size_mb="${DISK_SIZE_MB:-1024}"
    local memory_size_mb="${MEMORY_SIZE_MB:-256}"
    local kernel_pkg="${KERNEL_PKG:-linux-lts}"
    local overlay_dir="/overlay"
    local bios_dir="/opt/v86-bios"
    local work_dir="/tmp/arch-vm-work"
    local rootfs="${work_dir}/rootfs"
    local bootstrap_root="${work_dir}/bootstrap-root"
    local gpg_dir="${work_dir}/gnupg"
    local cache_dir="/var/cache/arch-vm-pkgcache"
    if [[ ! -d "${cache_dir}" ]]; then
        cache_dir="${work_dir}/pkg-cache"
    fi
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
DisableDownloadTimeout
ParallelDownloads = 3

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
    pacman-key --gpgdir "${gpg_dir}" --populate-from "${keyring_src}" --populate archlinux32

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
DisableDownloadTimeout
ParallelDownloads = 3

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
    local attempt
    for attempt in 1 2 3; do
        if pacman --config "${work_dir}/pacman-i686.conf" \
            --root "${rootfs}" \
            --noconfirm -S --needed "${packages[@]}"; then
            break
        fi
        if [[ "${attempt}" -eq 3 ]]; then
            echo "ERROR: Failed to install Arch Linux 32 packages after ${attempt} attempts." >&2
            exit 1
        fi
        echo "WARN: pacman download failed (attempt ${attempt}/3), retrying in 5s using cached packages..." >&2
        sleep 5
    done

    echo "==> Applying rootfs overlay..."
    cp -a "${overlay_dir}/etc/." "${rootfs}/etc/"
    # Arch Linux uses usrmerge (/sbin -> usr/bin), so install init directly into /usr/bin.
    install -Dm0755 "${overlay_dir}/sbin/init-arch-ctf" "${rootfs}/usr/bin/init-arch-ctf"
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

    # Locate installed kernel modules version and vmlinuz (modern Arch stores vmlinuz in /usr/lib/modules/<kver>/vmlinuz;
    # the mkinitcpio hook copies it into /boot only when pseudo-fs mounts are present).
    local kver
    kver="$(find "${rootfs}/usr/lib/modules" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | head -n 1)"
    if [[ -z "${kver}" ]]; then
        echo "ERROR: No kernel modules directory found in ${rootfs}/usr/lib/modules" >&2
        exit 1
    fi

    local vmlinuz_src
    vmlinuz_src="$(find "${rootfs}/boot" -maxdepth 1 -type f -name 'vmlinuz-*' | sort | head -n 1)"
    if [[ -z "${vmlinuz_src}" && -f "${rootfs}/usr/lib/modules/${kver}/vmlinuz" ]]; then
        vmlinuz_src="${rootfs}/usr/lib/modules/${kver}/vmlinuz"
    fi
    if [[ -z "${vmlinuz_src}" ]]; then
        echo "ERROR: No vmlinuz found in ${rootfs}/boot or ${rootfs}/usr/lib/modules/${kver}/vmlinuz" >&2
        exit 1
    fi

    echo "==> Copying kernel (${vmlinuz_src}) and building slim i686 initramfs (kver=${kver})..."
    cp "${vmlinuz_src}" "${out_dir}/vmlinuz"

    # Build a minimal, unprivileged, hardware-agnostic i686 initramfs directly from rootfs
    # (no mount/chroot/udev needed, decompressed .ko modules loaded with i686 busybox insmod).
    build_slim_initramfs "${rootfs}" "${kver}" "${out_dir}/initramfs.img" "${work_dir}/initrd"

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
    local version_query="?v=${image_version}"
    jq -n \
        --arg imageVersion "${image_version}" \
        --arg builtAt "${built_at}" \
        --argjson diskSizeBytes "${disk_size_bytes}" \
        --argjson memorySizeMb "${memory_size_mb}" \
        --arg kernelUrl "/arch-vm/vmlinuz${version_query}" \
        --arg initrdUrl "/arch-vm/initramfs.img${version_query}" \
        --arg diskUrl "/arch-vm/arch.img${version_query}" \
        --arg cmdline "${cmdline}" \
        --arg biosUrl "/arch-vm/seabios.bin${version_query}" \
        --arg vgaBiosUrl "/arch-vm/vgabios.bin${version_query}" \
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
