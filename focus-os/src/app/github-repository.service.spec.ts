import { GitHubRepositoryService, normalizeGitHubUrl } from './github-repository.service';

describe('public GitHub repositories', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('accepts repository links and rejects other destinations or embedded credentials', () => {
    expect(normalizeGitHubUrl('https://github.com/angular/angular.git/')).toBe('https://github.com/angular/angular');
    expect(normalizeGitHubUrl('https://github.com.evil.example/angular/angular')).toBeNull();
    expect(normalizeGitHubUrl('https://user:password@github.com/angular/angular')).toBeNull();
    expect(normalizeGitHubUrl('https://github.com/angular/angular/tree/main')).toBeNull();
  });

  it('loads public metadata and commits on demand, then caches them until refresh', async () => {
    const repo = { private: false, description: 'Example', language: 'TypeScript', default_branch: 'main' };
    const commits = [{ sha: 'a'.repeat(40), commit: { message: 'First line\nDetails', committer: { date: '2026-01-01T10:00:00Z' } } }];
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(repo), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(commits), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const service = new GitHubRepositoryService();
    const result = await service.load('https://github.com/angular/angular');
    expect(result.commits[0].message).toBe('First line');
    expect(result.commits[0].url).toBe('https://github.com/angular/angular/commit/' + 'a'.repeat(40));
    expect((await service.load('https://github.com/angular/angular')).name).toBe('angular/angular');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(repo), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));
    expect((await service.load('https://github.com/angular/angular', true)).commits).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('shows an accessible error for unavailable repositories', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
    await expect(new GitHubRepositoryService().load('https://github.com/example/missing'))
      .rejects.toThrow('not found or not publicly accessible');
  });
});
