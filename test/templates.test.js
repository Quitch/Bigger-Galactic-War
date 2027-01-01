"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  createContext,
  loadFile,
  plain,
} = require("../scripts/lib/scene-loader.js");

const SYSTEMS = "ui/main/game/galactic_war/shared/js/systems/";
const PLANETS = "main/game/galactic_war/shared/js/systems/planets";

// What RequireJS does with a module: a lone array is a dependency list, not a
// value, so the module's value is whatever the factory returns (#9).
function requireModule(file, dependencies) {
  const calls = [];
  const ctx = createContext({
    define: function () {
      calls.push(Array.prototype.slice.call(arguments));
    },
  });
  loadFile(ctx, SYSTEMS + file);
  assert.equal(calls.length, 1);
  const args = calls[0];
  const deps = Array.isArray(args[0]) ? args[0] : [];
  const factory = typeof args[0] === "function" ? args[0] : args[1];
  return {
    deps: plain(deps),
    value:
      typeof factory === "function"
        ? factory.apply(
            null,
            deps.map((id) => dependencies[id])
          )
        : undefined,
  };
}

// template-loader.js picks the first group whose Players band holds the count.
function groupFor(templates, players) {
  return templates.filter(
    (group) => group.Players[0] <= players && players <= group.Players[1]
  );
}

const planetList = { examplePlanetList: true };

const modules = {
  "pa-normal.js": requireModule("pa-normal.js", {}),
  "titans-normal.js": requireModule("titans-normal.js", {
    [PLANETS]: planetList,
  }),
};

describe("star system templates", () => {
  it("pa-normal.js depends on nothing", () => {
    assert.deepEqual(modules["pa-normal.js"].deps, []);
  });

  it("titans-normal.js depends on the planet list", () => {
    assert.deepEqual(modules["titans-normal.js"].deps, [PLANETS]);
  });

  for (const [file, module] of Object.entries(modules)) {
    describe(file, () => {
      const templates = module.value;

      it("is a list of four template groups", () => {
        assert.ok(Array.isArray(templates), "module value is not an array");
        assert.equal(templates.length, 4);
      });

      it("bands the groups 0-2, 3, 4 and 5-40", () => {
        assert.deepEqual(plain(templates.map((group) => group.Players)), [
          [0, 2],
          [3, 3],
          [4, 4],
          [5, 40],
        ]);
      });

      it("matches exactly one group for every player count", () => {
        for (let players = 0; players <= 40; players += 1) {
          assert.equal(groupFor(templates, players).length, 1, players);
        }
      });

      it("gives every group systems and every system planets", () => {
        for (const group of templates) {
          assert.ok(group.Systems.length > 0);
          for (const system of group.Systems) {
            assert.ok(system.Planets.length > 0);
          }
        }
      });

      it("caps solid planets at radius 800 and keeps gas giants at 1500", () => {
        for (const group of templates) {
          for (const system of group.Systems) {
            for (const planet of system.Planets.filter((p) => p.Radius)) {
              if (plain(planet.Biomes).join() === "gas") {
                assert.deepEqual(plain(planet.Radius), [1500, 1500]);
              } else {
                assert.ok(planet.Radius[1] <= 800, planet.Radius.join("-"));
              }
            }
          }
        }
      });
    });
  }

  it("titans-normal.js draws its random planets from the planet list", () => {
    const random = [];
    for (const group of modules["titans-normal.js"].value) {
      for (const system of group.Systems) {
        for (const planet of system.Planets) {
          if (planet.fromRandomList) {
            random.push(planet.fromRandomList);
          }
        }
      }
    }
    assert.ok(random.length > 0);
    assert.ok(random.every((list) => list === planetList));
  });
});
