export default function Masthead({ demo = false }: { demo?: boolean }) {
  return <header className="masthead">
    <div className="masthead-inner">
      <a className="wordmark" href="/" aria-label="Vyapaar management console">
        <span className="brand-mark" aria-hidden="true">v<span>.</span></span> vyapaar<span className="brand-dot">.</span>
      </a>
      <div className="header-actions">
        <span className="console-label">{demo ? 'Demo mode' : 'Management console'}</span>
        <a className={`button ${demo ? 'outline' : 'primary'}`} href={demo ? '/' : '/demo'}>
          {demo ? 'Back to admin' : 'Demo'}
        </a>
      </div>
    </div>
  </header>;
}
