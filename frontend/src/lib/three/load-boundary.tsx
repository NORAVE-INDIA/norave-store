"use client";

import { Component, type ReactNode } from "react";

/**
 * Shows the fallback when something inside cannot load (a photo or a 3D model that is missing or
 * refused), instead of the error reaching the page and taking the whole page down with it.
 */
export class LoadBoundary extends Component<{ fallback: ReactNode; children: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  /** Lets the page around it change too, for example swap a 3D view for a plain one. */
  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
