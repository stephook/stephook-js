// @vitest-environment jsdom
import type { StepKind } from '@stephook/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { choose, fill, holds, obstacle } from '../src/perform/page';
import { allMarked, explainProblem, fitsKind, markedAround } from '../src/markers';

const page = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};
afterEach(() => (document.body.innerHTML = ''));

const dialog = `<dialog data-stephook="k"><button data-stephook="k-approve">Yes</button></dialog>`;

describe('the kind of element a step can use', () => {
  it.each<[StepKind, string]>([
    ['fill', '<input>'],
    ['fill', '<input type="email">'],
    ['fill', '<input type="checkbox">'],
    ['fill', '<textarea></textarea>'],
    ['fill', '<select></select>'],
    ['fill', '<div contenteditable></div>'],
    ['fill', '<div contenteditable="true"></div>'],
    ['choose', '<select></select>'],
    ['choose', '<fieldset><input type="radio"></fieldset>'],
    ['choose', '<div><input type="checkbox"><input type="checkbox"></div>'],
    ['choose', '<input type="radio">'],
    ['choose', '<ul role="listbox"></ul>'],
    ['choose', '<button aria-controls="list"></button>'],
    ['click', '<button></button>'],
    ['click', '<a href="/next"></a>'],
    ['click', '<input type="submit">'],
    ['click', '<input type="button">'],
    ['click', '<input type="checkbox">'],
    ['click', '<input type="radio">'],
    ['click', '<summary></summary>'],
    ['click', '<div role="button"></div>'],
    ['click', '<span role="link"></span>'],
    ['click', '<li role="menuitem"></li>'],
    ['click', '<li role="tab"></li>'],
    ['click', '<li role="option"></li>'],
    ['confirm', '<button></button>'],
    ['confirm', '<input type="checkbox">'],
    ['confirm', '<div role="checkbox"></div>'],
    ['confirm', dialog],
    ['read', '<p></p>'],
    ['waitFor', '<div></div>'],
  ])('lets a %s use %s', (kind, html) => {
    expect(fitsKind(kind, page(html))).toBe(true);
  });

  it.each<[StepKind, string]>([
    ['fill', '<div></div>'],
    ['fill', '<label><input></label>'],
    ['fill', '<input type="hidden">'],
    ['fill', '<input type="submit">'],
    ['fill', '<div contenteditable="false"></div>'],
    ['fill', '<button></button>'],
    ['choose', '<div></div>'],
    ['choose', '<input>'],
    ['choose', '<button></button>'],
    ['click', '<div></div>'],
    ['click', '<a></a>'],
    ['click', '<input>'],
    ['click', '<form><button></button></form>'],
    ['confirm', '<div></div>'],
    ['confirm', '<dialog><button>Yes</button></dialog>'],
    ['confirm', '<input>'],
  ])('keeps a %s from %s', (kind, html) => {
    expect(fitsKind(kind, page(html))).toBe(false);
  });
});

describe('finding a marked element', () => {
  const rows = `
    <ul>
      <li><button data-stephook="row" data-stephook-id="haircut">Haircut</button></li>
      <li><button data-stephook="row" data-stephook-id="shave">Shave</button></li>
      <li><button data-stephook="row" data-stephook-id='a"b'>Odd</button></li>
    </ul>`;

  it('narrows a key that repeats by its value', () => {
    page(rows);
    expect(allMarked({ marker: 'row' })).toHaveLength(3);
    expect(allMarked({ marker: 'row', value: 'shave' }).map((each) => each.textContent)).toEqual([
      'Shave',
    ]);
    // A value is compared, never put in a selector.
    expect(allMarked({ marker: 'row', value: 'a"b' })).toHaveLength(1);
    expect(allMarked({ marker: 'row', value: 'colour' })).toEqual([]);
    expect(obstacle({ marker: 'row', value: 'shave' }, 'click')).toBeUndefined();
  });

  it('finds the marked element around a target, with the right value only', () => {
    page(
      `<div data-stephook="row" data-stephook-id="a"><div data-stephook="row" data-stephook-id="b"><i>x</i></div></div>`,
    );
    const target = document.querySelector('i')!;
    const valueAround = (value?: string) =>
      markedAround(target, { marker: 'row', value })?.getAttribute('data-stephook-id');
    expect(valueAround()).toBe('b');
    expect(valueAround('a')).toBe('a');
    expect(valueAround('c')).toBeUndefined();
  });

  it('uses none of several elements with a key when the step needs one', () => {
    page(rows);
    const blocked = obstacle({ marker: 'row' }, 'click');
    expect(blocked).toMatchObject({
      kind: 'not_operable',
      marking: { problem: 'repeated', found: '3 elements' },
    });
    expect(blocked!.message).toBe(
      '3 elements on the page have data-stephook="row", so none was used. Give each a data-stephook-id, and the step { key, value }.',
    );
  });

  it('says that a key is missing, with the value it looked for', () => {
    page(rows);
    expect(obstacle({ marker: 'row', value: 'colour' }, 'click')).toEqual({
      kind: 'not_found',
      message: 'No element on the page has data-stephook="row" data-stephook-id="colour".',
      marking: { problem: 'missing', found: 'no element' },
    });
  });

  it.each<[StepKind, string, string]>([
    ['fill', '<div data-stephook="k"><input></div>', '<div>'],
    ['choose', '<input data-stephook="k" type="text">', '<input type="text">'],
    ['click', '<div data-stephook="k">Go</div>', '<div>'],
    ['confirm', '<p data-stephook="k" role="note">Sure?</p>', '<p role="note">'],
  ])('uses no element of the wrong kind for a %s', (kind, html, found) => {
    page(html);
    const blocked = obstacle({ marker: 'k' }, kind);
    expect(blocked).toMatchObject({
      kind: 'not_operable',
      marking: { problem: 'wrong_kind', found },
    });
    expect(blocked!.message).toContain(`The element with data-stephook="k" is ${found}`);
    expect(blocked!.message).toContain(`a ${kind} step needs`);
  });

  it.each<[StepKind, string]>([
    ['fill', '<input data-stephook="k">'],
    ['choose', '<select data-stephook="k"><option>a</option></select>'],
    ['click', '<button data-stephook="k">Go</button>'],
    ['confirm', '<input type="checkbox" data-stephook="k">'],
    ['read', '<p data-stephook="k">$82</p>'],
    ['waitFor', '<div data-stephook="k"></div>'],
  ])('has nothing against the right kind for a %s', (kind, html) => {
    page(html);
    expect(obstacle({ marker: 'k' }, kind)).toBeUndefined();
  });

  it('takes a marked element inside another with the same key as one control', () => {
    page('<button data-stephook="k"><span data-stephook="k">Go</span></button>');
    expect(obstacle({ marker: 'k' }, 'click')).toBeUndefined();
  });

  it('explains each problem for whoever fixes the page', () => {
    expect(
      explainProblem({ problem: 'missing', found: 'no element' }, 'fill', { marker: 'zip' }),
    ).toBe('No element on the page has data-stephook="zip".');
  });
});

describe('radio buttons and checkboxes that share a key', () => {
  const radios = `
    <label><input type="radio" name="plan" value="basic" data-stephook="plan">Basic</label>
    <label><input type="radio" name="plan" value="full" data-stephook="plan">Full</label>`;

  it('are one control for a choose, and still not for a click', () => {
    page(radios);
    expect(obstacle({ marker: 'plan' }, 'choose')).toBeUndefined();
    expect(obstacle({ marker: 'plan' }, 'click')).toMatchObject({
      marking: { problem: 'repeated' },
    });
  });

  it('are picked from by value', () => {
    page(radios);
    const group = allMarked({ marker: 'plan' });
    choose(group[0]!, 'full', group);
    expect(group.map((each) => (each as HTMLInputElement).checked)).toEqual([false, true]);
    expect(holds(group[0]!, 'full', group)).toBe(true);
    expect(holds(group[0]!, 'basic', group)).toBe(false);
  });

  it('are picked from by public id only, when the step takes its ids from a catalog', () => {
    page(`<label><input type="radio" name="s" value="17" data-stephook="service"
        data-stephook-id="haircut">Cut</label>
      <label><input type="radio" name="s" value="23" data-stephook="service"
        data-stephook-id="colour">Haircut colour</label>`);
    const group = allMarked({ marker: 'service' });
    const checked = () => group.map((each) => (each as HTMLInputElement).checked);
    for (const not of ['17', 'Cut', 'massage']) {
      expect(() => choose(group[0]!, not, group, true)).toThrow(
        `The page doesn't offer "${not}". It offers: haircut, colour.`,
      );
    }
    expect(checked()).toEqual([false, false]);
    choose(group[0]!, 'colour', group, true);
    expect(checked()).toEqual([false, true]);
    expect(holds(group[0]!, 'colour', group, true)).toBe(true);
    expect(holds(group[0]!, '23', group, true)).toBe(false);
  });
});

describe('an editable element', () => {
  it('is filled as a person would, with an input event', () => {
    const element = page('<div contenteditable="true" data-stephook="note"></div>');
    const heard: string[] = [];
    for (const type of ['input', 'focusout']) {
      element.addEventListener(type, () => heard.push(type));
    }
    fill(element, 'Ring twice');
    expect(element.textContent).toBe('Ring twice');
    expect(heard).toContain('input');
    expect(heard).toContain('focusout');
  });
});

describe('the old attribute names, data-stephook-key and data-stephook-value', () => {
  const ids = (mark: { marker: string; value?: string }) => allMarked(mark).map(({ id }) => id);

  it('find an element, beside others that have the new ones', () => {
    page(`<ul>
      <li id="old-a" data-stephook-key="row" data-stephook-value="a"></li>
      <li id="new-b" data-stephook="row" data-stephook-id="b"></li>
      <li id="mixed-c" data-stephook="row" data-stephook-value="c"></li></ul>`);
    expect(ids({ marker: 'row' })).toEqual(['old-a', 'new-b', 'mixed-c']);
    expect(ids({ marker: 'row', value: 'a' })).toEqual(['old-a']);
    expect(ids({ marker: 'row', value: 'b' })).toEqual(['new-b']);
    expect(ids({ marker: 'row', value: 'c' })).toEqual(['mixed-c']);
  });

  it('give way to the new ones on an element that has both, which counts once', () => {
    page(`<button id="same" data-stephook="k" data-stephook-key="k">Go</button>
      <button id="other" data-stephook="new" data-stephook-key="old"
        data-stephook-id="1" data-stephook-value="2">Go</button>`);
    expect(obstacle({ marker: 'k' }, 'click')).toBeUndefined();
    expect(ids({ marker: 'new', value: '1' })).toEqual(['other']);
    expect(ids({ marker: 'new', value: '2' })).toEqual([]);
    expect(ids({ marker: 'old' })).toEqual([]);
  });

  it('are repeated with a new one that has the same key', () => {
    page('<button data-stephook-key="k">1</button><button data-stephook="k">2</button>');
    expect(obstacle({ marker: 'k' }, 'click')).toMatchObject({ marking: { problem: 'repeated' } });
  });

  it('mark a dialog, and the options of a choose', () => {
    const old = (html: string) =>
      html.replaceAll('data-stephook=', 'data-stephook-key=').replaceAll('-id=', '-value=');
    expect(fitsKind('confirm', page(old(dialog)))).toBe(true);
    const select = page(
      '<select data-stephook-key="s"><option value="17" data-stephook-value="cut">Cut</select>',
    );
    choose(select, 'cut', undefined, true);
    expect((select as HTMLSelectElement).value).toBe('17');
  });
});
