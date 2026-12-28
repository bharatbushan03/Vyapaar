import { Action, NextStep, Site } from '../market';
import PortraitArt from './portrait';
export const metadata = { title: 'About Vyapaar · Built for local shops' };
export default function About() {
  return (
    <Site theme="about">
      <section className="market-wrap story">
        <div>
          <h1>
            Keep the shop <em>in the neighbourhood.</em>
          </h1>
          <div className="market-actions">
            <Action href="/resources/videos">Watch the story</Action>
          </div>
        </div>
        <PortraitArt />
      </section>
      <section className="soft">
        <div className="market-wrap block">
          <h2>One order, two people.</h2>
          <div className="step-cards">
            {[
              [
                'A shopper asks',
                'Asha needs bread and potatoes. She checks a nearby shop and sends a request before leaving home.',
              ],
              [
                'The owner checks',
                'There’s one loaf left. The shopkeeper suggests a smaller quantity and Asha sees the revised price.',
              ],
              [
                'They meet at the counter',
                'Asha confirms the basket, receives a pickup alert and pays at collection. The owner sees the sale in the ledger.',
              ],
            ].map(([title, body], i) => (
              <article key={title}>
                <b>0{i + 1}</b>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <NextStep />
    </Site>
  );
}
