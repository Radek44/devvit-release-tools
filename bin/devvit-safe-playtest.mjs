#!/usr/bin/env node

import { main } from '../lib/playtest.mjs';

process.exitCode = await main();
