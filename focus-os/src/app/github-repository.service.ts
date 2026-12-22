import { Injectable } from '@angular/core';

export interface GitHubCommit { message: string; date: string; url: string; sha: string; }
export interface GitHubOverview { name: string; description: string; language: string; branch: string; updated: string; commits: GitHubCommit[]; }
const CACHE_MS = 5 * 60_000;

/** Accepts an HTTPS GitHub repository URL and returns a canonical URL. */
export function normalizeGitHubUrl(input: string): string | null {
  try {
    const url = new URL(input.trim());
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'github.com' || url.port || url.username || url.password || url.search || url.hash || parts.length !== 2) return null;
    const [owner, original] = parts;
    const repo = original.replace(/\.git$/i, '');
    if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner) || !/^[a-z0-9_.-]{1,100}$/i.test(repo) || repo === '.' || repo === '..') return null;
    return `https://github.com/${owner}/${repo}`;
  } catch { return null; }
}

/** Reads public repository information on demand and caches it in memory. */
@Injectable({ providedIn: 'root' })
export class GitHubRepositoryService {
  private readonly cache = new Map<string, { expires: number; value: GitHubOverview }>();

  /** Loads repository metadata and up to five commits from its default branch. */
  async load(url: string, refresh = false): Promise<GitHubOverview> {
    const canonical = normalizeGitHubUrl(url);
    if (!canonical) throw new Error('Enter a valid public GitHub repository URL.');
    const key = canonical.toLowerCase(), cached = this.cache.get(key);
    if (!refresh && cached && cached.expires > Date.now()) return cached.value;
    const path = canonical.slice('https://github.com/'.length);
    const repo = await this.request(`https://api.github.com/repos/${path}`);
    if (repo.private !== false) throw new Error('Only public repositories are supported.');
    const response = await fetch(`https://api.github.com/repos/${path}/commits?per_page=5`, { headers: { Accept: 'application/vnd.github+json' } });
    const commits = response.status === 409 ? [] : await this.parseResponse(response);
    const value = this.overview(path, repo, commits);
    this.cache.set(key, { value, expires: Date.now() + CACHE_MS });
    return value;
  }

  /** Requests JSON without sending GitHub credentials. */
  private async request(url: string): Promise<any> {
    return this.parseResponse(await fetch(url, { headers: { Accept: 'application/vnd.github+json' } }));
  }

  /** Explains common GitHub errors without treating a 404 as proof of privacy. */
  private async parseResponse(response: Response): Promise<any> {
    if (response.status === 404) throw new Error('Repository not found or not publicly accessible.');
    if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) throw new Error('GitHub request limit reached. Try again later.');
    if (!response.ok) throw new Error('GitHub is temporarily unavailable. Try again later.');
    return response.json();
  }

  /** Maps only the fields displayed by the interface. */
  private overview(path: string, repo: any, commits: any): GitHubOverview {
    return { name: path, description: repo.description || 'No description provided.', language: repo.language || 'Not specified',
      branch: repo.default_branch || 'Not specified', updated: repo.pushed_at || repo.updated_at || '',
      commits: Array.isArray(commits) ? commits.slice(0, 5).map((item: any) => this.commit(path, item)) : [] };
  }

  /** Builds a safe GitHub commit link from the returned SHA. */
  private commit(path: string, item: any): GitHubCommit {
    const sha = typeof item.sha === 'string' && /^[a-f0-9]{40}$/i.test(item.sha) ? item.sha : '';
    return { sha, message: String(item.commit?.message || 'Untitled commit').split('\n')[0],
      date: item.commit?.committer?.date || item.commit?.author?.date || '', url: sha ? `https://github.com/${path}/commit/${sha}` : '' };
  }
}
