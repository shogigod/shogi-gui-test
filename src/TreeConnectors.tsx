// Connector layer for the graphical book tree. The web implementation
// (TreeConnectors.web.tsx) renders smooth SVG paths; native platforms
// get no connector layer here (the node boxes and chips carry the
// information). Keeping the same props on both files lets App import
// "./TreeConnectors" without platform branches.
import React from "react";

export interface ConnectorPath {
  key: string;
  // SVG path data in the tree canvas coordinate space.
  d: string;
  color: string;
  // Optional SVG dash pattern, e.g. "4 3" for merge edges.
  dash?: string;
}

export interface TreeConnectorsProps {
  width: number;
  height: number;
  paths: ConnectorPath[];
}

export function TreeConnectors(_props: TreeConnectorsProps): React.JSX.Element | null {
  return null;
}
