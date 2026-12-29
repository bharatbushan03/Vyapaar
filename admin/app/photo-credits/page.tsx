import photos from '../photo-credits.json';
import { PublicFooter, PublicNav } from '../public-nav';

export const metadata = { title: 'Product photo credits | Vyapaar' };

export default function PhotoCredits() {
  return <><PublicNav/><main className="market-wrap" style={{paddingBlock:48,maxWidth:840}}>
    <h1>Product photo credits</h1>
    <p>These photos show the goods in our sample shops. They were resized and converted to WebP.
      Each photo retains its listed licence. The photographers do not endorse the shops.</p>
    {photos.map(c=><p key={c.source} style={{paddingBlock:14,borderBottom:'1px solid #DDD',overflowWrap:'anywhere'}}>
      <strong>{c.name}</strong><br/><a href={c.source}><u>{c.title}</u></a> by {c.author}
      {' · '}<a href={c.license_url}><u>{c.license}</u></a>
    </p>)}
  </main><PublicFooter/></>;
}
