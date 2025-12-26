import { SandboxProvider } from './types';
import { SandboxFactory } from './factory';

interface SandboxInfo {
  sandboxId: string;
  provider: SandboxProvider;
  createdAt: Date;
  lastAccessed: Date;
}

class SandboxManager {
  private sandboxes: Map<string, SandboxInfo> = new Map();
  private activeSandboxId: string | null = null;

  async getOrCreateProvider(sandboxId: string): Promise<SandboxProvider> {
    const existing = this.sandboxes.get(sandboxId);
    if (existing) {
      existing.lastAccessed = new Date();
      return existing.provider;
    }

    try {
      const provider = SandboxFactory.create();

      if (provider.constructor.name === 'E2BProvider') {
        const reconnected = await (provider as any).reconnect(sandboxId);
        if (reconnected) {
          this.sandboxes.set(sandboxId, {
            sandboxId,
            provider,
            createdAt: new Date(),
            lastAccessed: new Date(),
          });
          this.activeSandboxId = sandboxId;
          return provider;
        }
      }

      return provider;
    } catch (error) {
      console.error(
        `[SandboxManager] Error reconnecting to sandbox ${sandboxId}:`,
        error
      );
      throw error;
    }
  }

  registerSandbox(sandboxId: string, provider: SandboxProvider): void {
    this.sandboxes.set(sandboxId, {
      sandboxId,
      provider,
      createdAt: new Date(),
      lastAccessed: new Date(),
    });
    this.activeSandboxId = sandboxId;
  }

  getActiveProvider(): SandboxProvider | null {
    if (!this.activeSandboxId) return null;

    const sandbox = this.sandboxes.get(this.activeSandboxId);
    if (!sandbox) return null;

    sandbox.lastAccessed = new Date();
    return sandbox.provider;
  }

  getProvider(sandboxId: string): SandboxProvider | null {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return null;

    sandbox.lastAccessed = new Date();
    return sandbox.provider;
  }

  setActiveSandbox(sandboxId: string): boolean {
    if (!this.sandboxes.has(sandboxId)) return false;
    this.activeSandboxId = sandboxId;
    return true;
  }

  async terminateSandbox(sandboxId: string): Promise<void> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return;

    try {
      await sandbox.provider.terminate();
    } catch (error) {
      console.error(
        `[SandboxManager] Error terminating sandbox ${sandboxId}:`,
        error
      );
    }

    this.sandboxes.delete(sandboxId);
    if (this.activeSandboxId === sandboxId) {
      this.activeSandboxId = null;
    }
  }

  async terminateAll(): Promise<void> {
    await Promise.all(
      Array.from(this.sandboxes.values()).map(s =>
        s.provider
          .terminate()
          .catch(err =>
            console.error(
              `[SandboxManager] Error terminating sandbox ${s.sandboxId}:`,
              err
            )
          )
      )
    );

    this.sandboxes.clear();
    this.activeSandboxId = null;
  }

  async cleanup(maxAge: number = 3600000): Promise<void> {
    const now = Date.now();

    for (const [id, info] of this.sandboxes.entries()) {
      if (now - info.lastAccessed.getTime() > maxAge) {
        await this.terminateSandbox(id);
      }
    }
  }
}

/* -------------------------------------------------------
   ✅ SAFE GLOBAL SINGLETON (Next.js / Vercel compatible)
-------------------------------------------------------- */

const globalForSandbox = globalThis as unknown as {
  __sandboxManager?: SandboxManager;
};

export const sandboxManager =
  globalForSandbox.__sandboxManager ??
  (globalForSandbox.__sandboxManager = new SandboxManager());
