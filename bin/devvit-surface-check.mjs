#!/usr/bin/env node

import { main } from '../lib/surface-check.mjs';

process.exitCode = main();
