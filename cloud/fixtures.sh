#!/usr/bin/env bash
set -euo pipefail
dest="$PWD/build/cloud/fixtures"
mkdir -p "$dest"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "${1:?Pass the expo-explore checkout}" archive 1de4213db59dba306a2f9c930d514e83594b4455:test/ci/apps/wallet |tar xf - -C "$work"
patch -d "$work" -p1 <cloud/seed.patch
cd "$work"
export COPYFILE_DISABLE=1
tar czf "$dest/ios.tgz" .
npm pkg delete packageManager
echo node-linker=hoisted >.npmrc
pnpm import
tar czf "$dest/wallet.tgz" .
