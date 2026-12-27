'use client';

import { useState } from 'react';
import Workspace from '../workspace';
import { createDemoWorkspace } from './data';

export default function DemoDashboard() {
  const [demo] = useState(createDemoWorkspace);
  return <Workspace demo={demo} />;
}
