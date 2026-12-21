#!/bin/sh
# Sweep a few balance numbers and print the light / coin / strict / sharp inspector rows for each.
#   sh nothing-to-declare/sim/grid.sh [games] [players]
cd "$(dirname "$0")/../.."
G=${1:-1500}; P=${2:-4}
for fc in 3 4 5; do for ho in 2 3; do for val in "2,3,4,6,7,9" "3,4,5,6,7,9" "3,4,5,7,8,10"; do for bo in "6,3" "10,5"; do
  echo "fineC=$fc honest=$ho val=$val bonus=$bo"
  node nothing-to-declare/sim/sim.js "$G" "$P" "{\"BAL\":{\"fineC\":$fc,\"honest\":$ho,\"bonus\":[$bo]},\"VAL\":[$val]}" | grep -E "^(light|coin|strict|sharp)"
done; done; done; done
