'use client';

import { useEffect, useRef, useState } from 'react';
import { Photo, rupees, imageSource } from '../lib/api';

export function ProductPhoto({ url, name, size = 46 }: { url?: string | null; name: string; size?: number }) {
  const [broken, fail] = useState<string>();
  const src = imageSource(url);
  return src && src !== broken ? (
    <img className="product-photo" width={size} height={size} src={src} alt={name}
      loading="lazy" decoding="async" onError={() => fail(src)} />
  ) : (
    <span className="product-photo photo-empty" style={{width:size,height:size}} role="img"
      aria-label={'No photo available for ' + name}>No photo</span>
  );
}

function Credit({ photo }: { photo?: Photo }) {
  const credit = photo?.credit;
  if (!credit) return null;
  return <small className="photo-credit">
    <a href={credit.source} target="_blank" rel="noreferrer">{credit.title}</a>
    {' by '}{credit.author} · <a href={credit.license_url} target="_blank" rel="noreferrer">{credit.license}</a>
    {' · Resized to WebP'}
  </small>;
}

type Listing = {name:string; brand:string; price:number; unit:string; image_url?:string|null; photos?:Photo[]};

export function DetailPhoto({ product }: { product: Listing }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(0);
  const photos = product.photos ?? [];
  return <>
    <button type="button" className="wa-image" aria-label={'View ' + product.name}
      onClick={() => { setActive(0); dialog.current?.showModal(); }}>
      <ProductPhoto name={product.name} url={product.image_url} size={160} />
    </button>
    <dialog ref={dialog} className="photo-detail" aria-label={product.name}>
      <div className="dialog-head"><h2>{product.name}</h2>
        <button className="close-button" aria-label="Close details" onClick={() => dialog.current?.close()}>×</button>
      </div>
      <ProductPhoto name={product.name} url={photos[active]?.url ?? product.image_url} size={380} />
      {photos.length > 1 && <div className="photo-strip">{photos.map((photo, i) =>
        <button type="button" key={photo.id} onClick={() => setActive(i)} aria-pressed={i===active}
          aria-label={'Photo ' + (i+1)}><ProductPhoto name={product.name} url={photo.url} size={58}/></button>)}</div>}
      <strong>{product.brand && product.brand + " · "}{rupees(product.price)} / {product.unit}</strong>
      <Credit photo={photos[active]} />
    </dialog>
  </>;
}

export type Selection = {id:string; file?:File; url?:string; credit?:Photo['credit']};
export function photoPayload(shop: number, previous: Photo[], selected: Selection[]) {
  const body = new FormData();
  body.append('shop_id', String(shop));
  body.append('expected', JSON.stringify(previous.map(item => item.id)));
  let next = 0;
  body.append('order', JSON.stringify(selected.map(item => {
    if (!item.file) return item.id;
    body.append('files', item.file);
    return 'new:' + next++;
  })));
  return body;
}

function Preview({ item }: { item: Selection }) {
  const [url, setUrl] = useState(item.url);
  useEffect(() => {
    if (!item.file) return;
    const src = URL.createObjectURL(item.file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [item.file]);
  return <ProductPhoto name={item.file?.name || 'Product'} url={url} size={68} />;
}

export function PhotoEditor({ items, change, disabled }: {
  items:Selection[]; change:(items:Selection[])=>void; disabled:boolean;
}) {
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<number | null>(null);
  const open = (index: number|null) => { target.current = index; picker.current?.click(); };
  return <fieldset className="photo-editor" disabled={disabled}>
    <legend>Product photos · {items.length}/6</legend>
    <small>Use photos you own or have permission to use. JPEG, PNG or WebP, at least 128 px on each side. Up to 24 MB combined.</small>
    <input type="file" hidden ref={picker} multiple accept="image/png,image/jpeg,image/webp" onChange={event=>{
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (!files.length) return;
      const index = target.current;
      if (index !== null && files.length !== 1) return setError('Choose one replacement.');
      const next = [...items];
      next.splice(index ?? next.length, index === null ? 0 : 1,
        ...files.map(file => ({file, id: [file.name, file.size, file.lastModified].join('-')})));
      if (next.length > 6) return setError('Choose up to six photos.');
      if (new Set(next.map(item=>item.id)).size !== next.length) return setError('You already selected this photo.');
      setError(''); change(next);
    }}/>
    {items.map((item,i)=><div key={item.id} className="photo-choice">
      <Preview item={item}/>
      <div>
        {i===0 ? <strong>Primary</strong> : <button type="button" onClick={()=>change([item,...items.filter(x=>x!==item)])}>Make primary</button>}
        <button type="button" onClick={()=>open(i)}>Replace</button>
        <button type="button" onClick={()=>{ setError(''); change(items.filter(x=>x!==item)); }}>Remove</button>
      </div>
    </div>)}
    {items.length < 6 && <button type="button" className="button" onClick={()=>open(null)}>+ Add photos</button>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </fieldset>;
}
