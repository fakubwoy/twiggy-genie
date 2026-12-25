import { DishArt } from "./food-art";
import { Glyph, LampIcon } from "./icons";

/**
 * A scripted, static mini conversation for the signed-out landing page. It is
 * built from the real chat classes, and CSS plays each piece in once with a
 * fixed delay (see .demo in styles/landing.css). No JavaScript runs here.
 */
const DELAYS = [0, 600, 1100, 1600, 2300, 2900];

export function LandingDemo() {
  const d = (i: number) => ({ animationDelay: `${DELAYS[i]}ms` });
  return (
    <div className="demo" aria-label="Example conversation with Genie">
      <div className="msg-user" style={d(0)}>
        Something spicy under 300, I&apos;m allergic to peanuts
      </div>
      <div className="steps" style={d(1)}>
        <div className="step ok">
          <div className="summary-row">
            <span className="disc ok">
              <Glyph name="search" size={12} />
            </span>
            <span className="step-label">Searched restaurants</span>
            <span className="step-summary">6 places found, 4 kept out for your profile</span>
          </div>
        </div>
        <div className="step ok">
          <div className="summary-row">
            <span className="disc ok">
              <Glyph name="bag" size={12} />
            </span>
            <span className="step-label">Updated your cart</span>
            <span className="step-summary">1 item, Rs 258</span>
          </div>
        </div>
      </div>
      <div className="genie-turn" style={d(2)}>
        <span className="genie-avatar" aria-hidden>
          <LampIcon size={15} />
        </span>
        <div className="prose">
          <p>
            <strong>Chilli Paneer</strong> from Chaat Darbar fits: very spicy, no peanuts, Rs 228. Here is your preview.
          </p>
        </div>
      </div>
      <div className="preview-card demo-card" style={d(3)}>
        <div className="preview-head">
          <h3>Your order</h3>
          <span className="eta-chip">~31 min</span>
        </div>
        <ul className="menu-lines">
          <li>
            <span className="line-name">
              <DishArt name="Chilli Paneer" size={22} />1 × Chilli Paneer
            </span>
            <span className="leader" />
            <span>Rs 228</span>
          </li>
          <li className="muted">
            <span>Delivery fee</span>
            <span className="leader" />
            <span>Rs 30</span>
          </li>
          <li className="total">
            <span>Total</span>
            <span className="amount">Rs 258</span>
          </li>
        </ul>
        <div className="preview-actions">
          <span className="button small">Yes, place it</span>
          <span className="waiting-label">Waiting for your yes</span>
        </div>
      </div>
      <div className="msg-user" style={d(4)}>
        yes
      </div>
      <span className="stamp placed demo-stamp" style={d(5)}>
        Placed
      </span>
    </div>
  );
}
