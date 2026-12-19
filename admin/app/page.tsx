import Workspace from './workspace';

export default function Home() {
  return <>
    <header className="masthead">
      <div className="masthead-inner">
        <a className="wordmark" href="/" aria-label="Vyapaar management console">
          <span className="brand-mark" aria-hidden="true">v<span>.</span></span> vyapaar<span className="brand-dot">.</span>
        </a>
        <span className="console-label">Management console</span>
      </div>
    </header>
    <Workspace />
  </>;
}
