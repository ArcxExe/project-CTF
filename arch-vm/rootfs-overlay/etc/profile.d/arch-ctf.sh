# shellcheck shell=sh

case "$-" in
    *i*) ;;
    *) return 0 2>/dev/null || exit 0 ;;
esac

export TERM=xterm-256color
export LANG="${LANG:-C.UTF-8}"

if [ -r /etc/motd ] && [ -z "${ARCH_CTF_MOTD_SHOWN:-}" ]; then
    export ARCH_CTF_MOTD_SHOWN=1
    cat /etc/motd
fi

if [ -n "${BASH_VERSION:-}" ]; then
    if [ "$(id -u)" -eq 0 ]; then
        PS1='\[\e[1;36m\][\u@\h\[\e[0m\] \[\e[1;34m\]\W\[\e[1;36m\]]\[\e[1;31m\]#\[\e[0m\] '
    else
        PS1='\[\e[1;36m\][\u@\h\[\e[0m\] \[\e[1;34m\]\W\[\e[1;36m\]]\[\e[0m\]\$ '
    fi
fi

alias ls='ls --color=auto'
alias ll='ls -la --color=auto'
