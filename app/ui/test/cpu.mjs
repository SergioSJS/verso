// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How long a piece of work takes, for the tests that hold a cost to a bound:
// the processor's time of this thread, in ms, never the clock's. On a machine
// busy with something else (2026-12-23, a load of 90) the clock ran twelve
// times over the bound with the work unchanged.

const usage = (process.threadCpuUsage ?? process.cpuUsage).bind(process);

export const cpuNow = () => {
  const { user, system } = usage();
  return (user + system) / 1000;
};
