import { Action, Site } from './market';
export default function NotFound() {
  return (
    <Site theme="lost">
      <section className="market-wrap page-block">
        <div aria-hidden="true" className="error-code">
          4<img src="/examples/red_apple.webp" alt="" />4
        </div>
        <h1>We couldn’t find that page.</h1>
        <div className="market-actions">
          <Action href="/store">Find a shop</Action>
          <Action href="/" light>
            Back home
          </Action>
        </div>
      </section>
    </Site>
  );
}
