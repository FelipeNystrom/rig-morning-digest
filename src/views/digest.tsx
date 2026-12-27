import type { Digest } from '../digest/types.js';

export function DigestPage({ night, digest }: { night: string; digest: Digest }) {
  const { rows, badLines } = digest;

  return (
    <>
      <h1>digest · {night}</h1>
      {badLines > 0 && (
        <p class="warn">{badLines} bad {badLines === 1 ? 'line' : 'lines'}</p>
      )}
      {rows.length === 0 ? (
        <p class="mute">nothing ran</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">job</th>
              <th scope="col">owner</th>
              <th scope="col">runs</th>
              <th scope="col">retries</th>
              <th scope="col">last status</th>
              <th scope="col">last error</th>
              <th scope="col">first at</th>
              <th scope="col">last at</th>
              <th scope="col">failed overnight</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr>
                <th scope="row">{row.job}</th>
                <td>{row.owner || '—'}</td>
                <td>{row.runs}</td>
                <td>{row.retries >= 3 ? <strong class="warn">{row.retries} (high)</strong> : row.retries}</td>
                <td>{row.lastStatus}</td>
                <td>{row.lastError || '—'}</td>
                <td>{row.firstAt}</td>
                <td>{row.lastAt}</td>
                <td>{row.failed ? <strong class="warn">yes</strong> : 'no'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
