"""Copy the web interface to a router that already runs OpenWrt, without rebuilding the image.

Usage: python deploy.py [router-ip]
The root password is read from R4AC_PASSWORD, or asked for. Requires: pip install paramiko
LuCI is not needed; the rpcd-mod-luci, rpcd-mod-ucode, cgi-io and uhttpd-mod-ubus packages are.
"""
import getpass
import os
import sys

import paramiko

HERE = os.path.dirname(os.path.abspath(__file__))
ACL = "usr/share/rpcd/acl.d/custom-ui.json"
PLUGIN = "usr/share/rpcd/ucode/r4ac"
EXECUTABLE = "/usr/sbin/r4ac-watchdog /usr/sbin/r4ac-repeater /www/cgi-bin/luci"
REDIRECT = "etc/uci-defaults/99-r4ac-redirect"
CREDITS = "etc/uci-defaults/99-r4ac-credits"
HTTPS = "etc/uci-defaults/99-r4ac-https"


def files():
    web = os.path.join(HERE, "web")
    for folder, _, names in os.walk(web):
        for name in names:
            if name == "mock.js":
                continue
            local = os.path.join(folder, name)
            yield local, "/www/" + os.path.relpath(local, web).replace(os.sep, "/")
    yield os.path.join(HERE, "overlay", *ACL.split("/")), "/" + ACL
    yield os.path.join(HERE, "overlay", *PLUGIN.split("/")), "/" + PLUGIN
    yield os.path.join(HERE, "overlay", "www", "cgi-bin", "luci"), "/www/cgi-bin/luci"
    yield os.path.join(HERE, "overlay", "etc", "config", "r4ac_ui"), "/etc/config/r4ac_ui"
    for script in ("r4ac-watchdog", "r4ac-repeater"):
        yield os.path.join(HERE, "overlay", "usr", "sbin", script), "/usr/sbin/" + script


def run(client, command, data=None):
    stdin, stdout, _ = client.exec_command(command)
    if data is not None:
        stdin.write(data)
    stdin.close()
    code = stdout.channel.recv_exit_status()
    if code:
        raise RuntimeError("%s failed with code %d" % (command, code))


KNOWN_HOSTS = os.path.join(os.path.expanduser("~"), ".r4ac_flasher", "known_hosts")


def _read_known():
    try:
        with open(KNOWN_HOSTS, encoding="utf-8") as f:
            return {line.split()[0]: line.strip() for line in f if line.strip() and not line.startswith("#")}
    except OSError:
        return {}


def _write_known(host, line):
    os.makedirs(os.path.dirname(KNOWN_HOSTS), exist_ok=True)
    with open(KNOWN_HOSTS, "a", encoding="utf-8") as f:
        f.write(line + "\n")


class TrustOnFirstUse(paramiko.MissingHostKeyPolicy):
    """Remember a router's SSH key the first time, and refuse it if it ever changes.

    Accepting every key silently (AutoAddPolicy) lets any machine on the LAN claim
    to be the router and read the password typed into this tool.
    """

    def __init__(self, prompt=True):
        self.prompt = prompt

    def missing_host_key(self, client, hostname, key):
        line = "%s %s %s" % (hostname, key.get_name(), key.get_base64())
        known = _read_known()
        old = known.get(hostname)
        if old:
            if old != line:
                raise paramiko.SSHException(
                    "The SSH key of %s has CHANGED. Someone may be intercepting this "
                    "connection. If you really reinstalled the router, delete the old "
                    "line for %s in %s." % (hostname, hostname, KNOWN_HOSTS))
            return
        if self.prompt and sys.stdin.isatty():
            print("First SSH connection to %s" % hostname)
            print("  key: %s %s" % (key.get_name(), key.get_base64()[:40] + "..."))
            answer = input("Trust this key? [y/N] ").strip().lower()
            if answer not in ("y", "yes"):
                sys.exit("Stopped: the key of %s was not trusted." % hostname)
        _write_known(hostname, line)
        print("Saved the SSH key of %s to %s" % (hostname, KNOWN_HOSTS))


def host_key_policy(host):
    return TrustOnFirstUse()


def connect(client, host, password):
    """A router without a password wants SSH "none" sign-in, not an empty password."""
    client.set_missing_host_key_policy(host_key_policy(host))
    try:
        client.connect(host, username="root", password=password or None, timeout=10, look_for_keys=False, allow_agent=False)
    except paramiko.AuthenticationException:
        sys.exit("The router refused that password. Run this again and retype it.")
    except paramiko.SSHException:
        transport = client.get_transport()
        if password or transport is None or not transport.is_active():
            raise
        try:
            transport.auth_none("root")
        except paramiko.AuthenticationException:
            sys.exit("This router has a password. Run this again and type it.")


def main():
    host = sys.argv[1] if len(sys.argv) > 1 else "192.168.1.1"
    password = os.environ.get("R4AC_PASSWORD")
    if password is None:
        password = getpass.getpass("Root password for %s (Enter if none): " % host)
    client = paramiko.SSHClient()
    connect(client, host, password)
    try:
        run(client, "mkdir -p /www/js /www/css /www/cgi-bin /usr/share/rpcd/ucode; true")
        for local, remote in files():
            if remote == "/etc/config/r4ac_ui":
                stdin, stdout, _ = client.exec_command("test -f " + remote)
                if stdout.channel.recv_exit_status() == 0:
                    continue  # keep the user's appearance settings
            with open(local, "rb") as f:
                run(client, "cat > " + remote, f.read().replace(b"\r\n", b"\n"))
            print("uploaded", remote)
        run(client, "chmod 755 " + EXECUTABLE + " && /etc/init.d/rpcd restart")
        for script in (REDIRECT, HTTPS):
            with open(os.path.join(HERE, "overlay", *script.split("/")), "rb") as f:
                run(client, "sh", f.read().replace(b"\r\n", b"\n"))
        run(client, "/etc/init.d/uhttpd restart")
        with open(os.path.join(HERE, "overlay", *CREDITS.split("/")), "rb") as f:
            run(client, "sh", f.read().replace(b"\r\n", b"\n"))
    finally:
        client.close()
    print("Done. Open http://%s/" % host)


if __name__ == "__main__":
    main()
