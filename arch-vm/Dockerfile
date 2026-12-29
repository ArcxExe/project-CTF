FROM archlinux:latest

RUN pacman-key --init \
    && pacman-key --populate archlinux \
    && pacman -Sy --noconfirm archlinux-keyring \
    && pacman -Syu --noconfirm --needed \
        arch-install-scripts \
        binutils \
        ca-certificates \
        cpio \
        curl \
        e2fsprogs \
        gzip \
        jq \
    && pacman -Scc --noconfirm

ARG V86_COMMIT=d7a5364
RUN mkdir -p /opt/v86-bios && \
    if curl -fsSL --retry 3 --connect-timeout 15 \
            "https://raw.githubusercontent.com/copy/v86/${V86_COMMIT}/bios/seabios.bin" \
            -o /opt/v86-bios/seabios.bin \
       && curl -fsSL --retry 3 --connect-timeout 15 \
            "https://raw.githubusercontent.com/copy/v86/${V86_COMMIT}/bios/vgabios.bin" \
            -o /opt/v86-bios/vgabios.bin; then \
        echo "copy/v86@${V86_COMMIT} raw GitHub BIOS ROMs" > /opt/v86-bios/SOURCE; \
    else \
        echo "WARN: Could not download v86 BIOS ROMs from copy/v86@${V86_COMMIT}; falling back to Arch seabios package" >&2; \
        rm -f /opt/v86-bios/seabios.bin /opt/v86-bios/vgabios.bin; \
        pacman -Sy --noconfirm --needed seabios; \
        cp /usr/share/qemu/bios.bin /opt/v86-bios/seabios.bin; \
        cp /usr/share/qemu/vgabios-stdvga.bin /opt/v86-bios/vgabios.bin; \
        pacman -Scc --noconfirm; \
        echo "fallback: Arch seabios package (/usr/share/qemu/bios.bin, vgabios-stdvga.bin)" > /opt/v86-bios/SOURCE; \
    fi && \
    test -s /opt/v86-bios/seabios.bin && \
    test -s /opt/v86-bios/vgabios.bin

COPY rootfs-overlay /overlay
COPY build-image.sh /usr/local/bin/build-image.sh
RUN chmod 0755 /usr/local/bin/build-image.sh /overlay/sbin/init-arch-ctf

ENTRYPOINT ["/usr/local/bin/build-image.sh", "--inside-container"]
