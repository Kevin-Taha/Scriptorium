// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { registerTextLayer, unregisterTextLayer } from './textSelection';

/** Two lines; the second has its words split into runs, as after alignment. */
function layer() {
  const root = document.createElement('div');
  root.className = 'textLayer';
  root.innerHTML =
    '<span role="presentation">first line</span>' +
    '<span role="presentation">ab<text-run> </text-run><text-run>cd</text-run></span>';
  const end = document.createElement('div');
  root.append(end);
  document.body.append(root);
  registerTextLayer(root, end);
  return { root, end };
}

/** Selects from the first line to `offset` in `node`, the way a forward drag does. */
function select(from: Node, node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(from, 0);
  range.setEnd(node, offset);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

// These run without native gap handling, where the end-of-content element is moved by hand.
describe('the end-of-content element', () => {
  let cleanup = () => {};
  afterEach(() => cleanup());

  it('stays beside a line when the selection ends at a word run inside it', () => {
    const { root, end } = layer();
    cleanup = () => {
      unregisterTextLayer(root);
      root.remove();
    };
    const [first, second] = root.querySelectorAll('span');
    select(first.firstChild!, second.querySelectorAll('text-run')[1].firstChild!, 0);
    expect(end.previousSibling).toBe(second);
  });

  it('goes back to the line before when the selection ends at the start of a line', () => {
    const { root, end } = layer();
    cleanup = () => {
      unregisterTextLayer(root);
      root.remove();
    };
    const [first, second] = root.querySelectorAll('span');
    select(first.firstChild!, second.firstChild!, 0);
    expect(end.previousSibling).toBe(first);
  });
});
