"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  createContext,
  loadScene,
  plain,
} = require("../scripts/lib/scene-loader.js");

// gw_start.html:76-82 and gw_balance.js:10-25 in the base game.
function stockGwStart() {
  const options = [0, 1, 2, 3, 4].map(
    (value) => '<option value="' + value + '">'
  );
  const balance = {
    numberOfSystems: [18, 24, 36, 54, 78],
    galaxySizeDiffMod: [1.25, 1.2, 1.15, 1.1, 1.0],
  };
  const localised = [];
  const required = [];
  const ctx = createContext({
    $: (selector) => {
      assert.equal(selector, "#game-size");
      return {
        selector: selector,
        append: (html) => {
          options.push(...html.match(/<option value="\d+">/g));
        },
      };
    },
    locTree: (element) => localised.push(element.selector),
    requireGW: (ids, callback) => {
      required.push(ids);
      callback(balance);
    },
  });
  return { ctx, options, balance, localised, required };
}

describe("size.js", () => {
  it("adds four sizes after the stock five, in index order", () => {
    const { ctx, options } = stockGwStart();

    loadScene(ctx, "gw_start");

    assert.deepEqual(
      options.map((option) => Number(option.match(/\d+/)[0])),
      [0, 1, 2, 3, 4, 5, 6, 7, 8]
    );
  });

  it("extends both balance arrays to match the dropdown", () => {
    const { ctx, balance, required } = stockGwStart();

    loadScene(ctx, "gw_start");

    assert.deepEqual(plain(required), [["shared/gw_balance"]]);
    assert.deepEqual(
      balance.numberOfSystems,
      [18, 24, 36, 54, 78, 108, 144, 186, 234]
    );
    assert.deepEqual(
      balance.galaxySizeDiffMod,
      [1.25, 1.2, 1.15, 1.1, 1.0, 0.95, 0.9, 0.85, 0.8]
    );
  });

  it("localises the new options", () => {
    const { ctx, localised } = stockGwStart();

    loadScene(ctx, "gw_start");

    assert.deepEqual(localised, ["#game-size"]);
  });

  it("logs the error when the scene has no GW require context", () => {
    const { ctx, balance } = stockGwStart();
    delete ctx.requireGW;

    loadScene(ctx, "gw_start");

    assert.equal(balance.numberOfSystems.length, 5);
    assert.equal(ctx.console.lines.error.length, 2);
    assert.equal(
      ctx.console.lines.error[0],
      "ReferenceError: requireGW is not defined"
    );
    assert.match(
      ctx.console.lines.error[1],
      /^Bigger Galactic War: ReferenceError: requireGW is not defined\n/
    );
  });
});

describe("zoom.js", () => {
  // gw_play.js:996-997: the galaxy view's zoom and minimum are observables.
  function gwPlay(zoom, minZoom) {
    const deferred = [];
    const centred = [];
    const observable = (value) =>
      function (next) {
        if (arguments.length) {
          value = next;
        }
        return value;
      };
    const ctx = createContext({
      setTimeout: (callback) => deferred.push(callback),
      model: {
        galaxy: { zoom: observable(zoom), minZoom: observable(minZoom) },
        centerOnPlayer: () => centred.push(true),
      },
    });
    loadScene(ctx, "gw_play");
    return { ctx, deferred, centred };
  }

  it("waits for gw_play's own setup before it moves the view", () => {
    const { ctx, deferred, centred } = gwPlay(0.1, 0.2);

    assert.equal(deferred.length, 1);
    assert.equal(ctx.model.galaxy.zoom(), 0.1);
    assert.equal(centred.length, 0);
  });

  it("raises a zoom below the minimum and centres on the player", () => {
    const { ctx, deferred, centred } = gwPlay(0.1, 0.2);

    deferred[0]();

    assert.equal(ctx.model.galaxy.zoom(), 0.2);
    assert.equal(centred.length, 1);
  });

  it("keeps a zoom above the minimum", () => {
    const { ctx, deferred, centred } = gwPlay(0.5, 0.2);

    deferred[0]();

    assert.equal(ctx.model.galaxy.zoom(), 0.5);
    assert.equal(centred.length, 1);
  });
});
