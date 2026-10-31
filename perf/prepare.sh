#!/usr/bin/env bash
set -euo pipefail

echo "== CPUs (the fast P-cores have the higher MAXMHZ) =="
lscpu --extended=CPU,CORE,MAXMHZ
echo
echo "== Memory =="
free -h
echo
echo "== Disks (ROTA 0 = SSD) =="
lsblk -d -o NAME,ROTA,SIZE,MODEL
echo
echo "== CPU governor =="
cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null || echo "unknown"
echo
echo "Run these yourself before the test (they ask for your password):"
echo "  sudo cpupower frequency-set -g performance"
echo "  sudo sysctl -w vm.swappiness=10"
