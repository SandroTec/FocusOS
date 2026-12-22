import { DatePipe } from '@angular/common';
import { Component, inject, input, OnChanges, signal } from '@angular/core';
import { GitHubOverview, GitHubRepositoryService, normalizeGitHubUrl } from './github-repository.service';

/** Shows public repository details only when explicitly expanded. */
@Component({ selector: 'app-project-github', standalone: true, imports: [DatePipe], templateUrl: './project-github.html' })
export class ProjectGithub implements OnChanges {
  readonly url = input.required<string>();
  private readonly github = inject(GitHubRepositoryService);
  protected readonly overview = signal<GitHubOverview | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private request = 0;

  /** Ignores old responses when a linked repository changes. */
  ngOnChanges(): void { this.request++; this.overview.set(null); this.error.set(''); this.loading.set(false); }
  protected get safeUrl(): string | null { return normalizeGitHubUrl(this.url()); }

  /** Loads data the first time a user opens the section. */
  protected opened(event: Event): void {
    if ((event.target as HTMLDetailsElement).open && !this.overview() && !this.loading()) void this.load();
  }

  /** Fetches the latest public repository details. */
  protected async load(refresh = false): Promise<void> {
    const current = ++this.request;
    this.loading.set(true); this.error.set('');
    try { const data = await this.github.load(this.url(), refresh); if (current === this.request) this.overview.set(data); }
    catch (error) { if (current === this.request) this.error.set(error instanceof TypeError ? 'Could not connect to GitHub. Try again later.' : error instanceof Error ? error.message : 'Could not load GitHub data.'); }
    finally { if (current === this.request) this.loading.set(false); }
  }
}
