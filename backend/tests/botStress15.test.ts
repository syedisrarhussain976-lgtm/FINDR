import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app.js";
import { resetDbForTests } from "../src/db/database.js";
import { resetDemoDataset } from "../src/db/seedDemo.js";

interface BotAccount {
  id: string;
  regNo?: string;
  accessId?: string;
  fullName: string;
  category: "STUDENT" | "VISITOR" | "STAFF" | "FACULTY";
  password: string;
  token: string;
}

async function makeColoredJpeg(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: { width: 160, height: 120, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 82 })
    .toBuffer();
}

describe("FINDR 15-Bot Multi-User Concurrent Stress & End-to-End Bug Audit", () => {
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  const lostBots: BotAccount[] = [];
  const foundBots: BotAccount[] = [];
  const nonStudentBots: BotAccount[] = [];

  before(async () => {
    process.env.NODE_ENV = "test";
    resetDbForTests(":memory:");
    await resetDemoDataset();
    app = createApp();

    const adminRes = await request(app)
      .post("/api/auth/login")
      .send({ registrationNumber: "252U1R0001", password: "AuroraAdmin@2026" });
    assert.equal(adminRes.status, 200);
    adminToken = adminRes.body.token;
  });

  it("registers and logs in 15 concurrent bots (10 students + 3 visitor/staff/faculty + 2 edge bots)", async () => {
    const registrations = [];

    for (let i = 1; i <= 5; i++) {
      const regNo = `252U1R200${i}`;
      registrations.push(
        request(app)
          .post("/api/auth/register")
          .send({
            userCategory: "STUDENT",
            registrationNumber: regNo,
            fullName: `Lost Bot ${i}`,
            password: `BotPass2026_${i}`,
          })
          .then((res) => ({ kind: "LOST" as const, regNo, i, res }))
      );
    }

    for (let i = 1; i <= 5; i++) {
      const regNo = `252U1R210${i}`;
      registrations.push(
        request(app)
          .post("/api/auth/register")
          .send({
            userCategory: "STUDENT",
            registrationNumber: regNo,
            fullName: `Found Bot ${i}`,
            password: `BotPass2026_${i}`,
          })
          .then((res) => ({ kind: "FOUND" as const, regNo, i, res }))
      );
    }

    const nonStudentCats = ["VISITOR", "STAFF", "FACULTY"] as const;
    for (let i = 0; i < nonStudentCats.length; i++) {
      const category = nonStudentCats[i];
      registrations.push(
        request(app)
          .post("/api/auth/register")
          .send({
            userCategory: category,
            fullName: `Campus ${category} Bot`,
            password: `NonStuPass2026_${i}`,
          })
          .then((res) => ({ kind: "NON_STU" as const, category, i, res }))
      );
    }

    // 2 extra edge-case / security bots
    for (let i = 1; i <= 2; i++) {
      const regNo = `252U1R220${i}`;
      registrations.push(
        request(app)
          .post("/api/auth/register")
          .send({
            userCategory: "STUDENT",
            registrationNumber: regNo,
            fullName: `Edge Bot ${i}`,
            password: `EdgePass2026_${i}`,
          })
          .then((res) => ({ kind: "EDGE" as const, regNo, i, res }))
      );
    }

    const results = await Promise.all(registrations);
    assert.equal(results.length, 15);

    for (const item of results) {
      assert.equal(
        item.res.status,
        201,
        `Registration failed for ${item.kind}: ${JSON.stringify(item.res.body)}`
      );
      assert.ok(item.res.body.token);

      if (item.kind === "LOST") {
        lostBots.push({
          id: item.res.body.user.id,
          regNo: item.regNo,
          fullName: item.res.body.user.fullName,
          category: "STUDENT",
          password: `BotPass2026_${item.i}`,
          token: item.res.body.token,
        });
      } else if (item.kind === "FOUND") {
        foundBots.push({
          id: item.res.body.user.id,
          regNo: item.regNo,
          fullName: item.res.body.user.fullName,
          category: "STUDENT",
          password: `BotPass2026_${item.i}`,
          token: item.res.body.token,
        });
      } else if (item.kind === "NON_STU") {
        nonStudentBots.push({
          id: item.res.body.user.id,
          accessId: item.res.body.accessId,
          fullName: item.res.body.user.fullName,
          category: item.category,
          password: `NonStuPass2026_${item.i}`,
          token: item.res.body.token,
        });
      }
    }

    // Verify all 3 non-student bots can re-login by Name+Category AND by Access ID
    for (const bot of nonStudentBots) {
      const loginName = await request(app).post("/api/auth/login").send({
        fullName: bot.fullName,
        userCategory: bot.category,
        password: bot.password,
      });
      assert.equal(loginName.status, 200);

      const loginId = await request(app).post("/api/auth/login").send({
        registrationNumber: bot.accessId,
        password: bot.password,
      });
      assert.equal(loginId.status, 200);
    }
  });

  it("simulates 5 concurrent Lost + 5 concurrent Found reports with image uploads, semantic matching, verification, and recovery", async () => {
    const scenarios = [
      {
        lostTitle: "Black Sony Wireless Headphones",
        foundTitle: "Dark Bluetooth Headset",
        cat: "Electronics",
        lostDesc: "Black wireless headphones with silver hinges lost near Library.",
        foundDesc: "Dark cordless headset with metallic hinges found near Library.",
        colour: "Black",
        rgb: [20, 22, 26] as [number, number, number],
        lat: 17.53886,
        lng: 78.91704,
        area: "Library",
        secretQ: "What sticker is on the case?",
        secretA: "aurora rocket",
      },
      {
        lostTitle: "Blue Steel Water Flask",
        foundTitle: "Navy Insulated Bottle",
        cat: "Bottle / Flask",
        lostDesc: "Blue stainless steel bottle lost at Volleyball Ground.",
        foundDesc: "Navy metal water flask picked up beside Volleyball Ground.",
        colour: "Blue",
        rgb: [30, 70, 180] as [number, number, number],
        lat: 17.53976,
        lng: 78.9166,
        area: "Volleyball Ground",
        secretQ: "What initial is scratched at the bottom?",
        secretA: "K9",
      },
      {
        lostTitle: "Silver Casio Scientific Calculator",
        foundTitle: "Grey Scientific Calculator",
        cat: "Electronics",
        lostDesc: "Silver Casio calculator left inside Canteen seating area.",
        foundDesc: "Grey Casio scientific calculator found on Canteen table.",
        colour: "Silver",
        rgb: [165, 170, 175] as [number, number, number],
        lat: 17.53982,
        lng: 78.91608,
        area: "Canteen",
        secretQ: "What name is written inside the slide cover?",
        secretA: "bot3",
      },
      {
        lostTitle: "Red Leather Keychain & Keys",
        foundTitle: "Red Keyring with Two Keys",
        cat: "Keys",
        lostDesc: "Red leather keychain with hostel room keys dropped near Mess.",
        foundDesc: "Red keyring holding two metal keys found outside Mess.",
        colour: "Red",
        rgb: [190, 35, 35] as [number, number, number],
        lat: 17.5394,
        lng: 78.91608,
        area: "Mess",
        secretQ: "What tag number is engraved on the ring?",
        secretA: "404",
      },
      {
        lostTitle: "Green Canvas Backpack",
        foundTitle: "Olive Green Rucksack",
        cat: "Bag / Backpack",
        lostDesc: "Green canvas backpack left near Football Ground bleachers.",
        foundDesc: "Green cloth rucksack found at Football Ground sideline.",
        colour: "Green",
        rgb: [35, 130, 55] as [number, number, number],
        lat: 17.54004,
        lng: 78.91692,
        area: "Football Ground",
        secretQ: "What notebook brand is in the front pocket?",
        secretA: "classmate",
      },
    ];

    const now = Date.now();
    const lostSubmissions = await Promise.all(
      scenarios.map(async (s, idx) => {
        const img = await makeColoredJpeg(...s.rgb);
        return request(app)
          .post("/api/reports")
          .set("Authorization", `Bearer ${lostBots[idx].token}`)
          .field("reportType", "LOST")
          .field("title", s.lostTitle)
          .field("category", s.cat)
          .field("description", s.lostDesc)
          .field("primaryColour", s.colour)
          .field("areaLabel", s.area)
          .field("latitude", String(s.lat))
          .field("longitude", String(s.lng))
          .field("eventTimestamp", new Date(now - 50 * 60000).toISOString())
          .field("privateQuestion", s.secretQ)
          .field("privateAnswer", s.secretA)
          .attach("image", img, { filename: `lost_${idx}.jpg`, contentType: "image/jpeg" });
      })
    );

    for (const r of lostSubmissions) {
      assert.equal(r.status, 201, `Lost report failed: ${JSON.stringify(r.body)}`);
      assert.ok(r.body.report.imagePath);
    }

    const foundSubmissions = await Promise.all(
      scenarios.map(async (s, idx) => {
        const img = await makeColoredJpeg(...s.rgb);
        return request(app)
          .post("/api/reports")
          .set("Authorization", `Bearer ${foundBots[idx].token}`)
          .field("reportType", "FOUND")
          .field("title", s.foundTitle)
          .field("category", s.cat)
          .field("description", s.foundDesc)
          .field("primaryColour", s.colour)
          .field("areaLabel", s.area)
          .field("latitude", String(s.lat + 0.00005))
          .field("longitude", String(s.lng - 0.00004))
          .field("eventTimestamp", new Date(now - 20 * 60000).toISOString())
          .attach("image", img, { filename: `found_${idx}.jpg`, contentType: "image/jpeg" });
      })
    );

    for (const r of foundSubmissions) {
      assert.equal(r.status, 201, `Found report failed: ${JSON.stringify(r.body)}`);
      assert.ok(r.body.investigation.matchesFound >= 1, `Expected >=1 match, got ${JSON.stringify(r.body)}`);
      // Verify uploaded image is actually fetchable from HTTP endpoint
      const imgGet = await request(app).get(r.body.report.imagePath);
      assert.equal(imgGet.status, 200);
      assert.match(imgGet.headers["content-type"], /^image\/jpeg/);
    }

    // Complete end-to-end verification + handover for all 5 matched pairs
    for (let idx = 0; idx < 5; idx++) {
      const mRes = await request(app)
        .get("/api/matches")
        .set("Authorization", `Bearer ${lostBots[idx].token}`);
      assert.equal(mRes.status, 200);
      const match = mRes.body.matches.find(
        (m: { lostReportId: string; foundReportId: string }) =>
          m.lostReportId === lostSubmissions[idx].body.report.id &&
          m.foundReportId === foundSubmissions[idx].body.report.id
      );
      assert.ok(match, `Match not found for pair ${idx}`);

      const startV = await request(app)
        .post(`/api/matches/${match.id}/verification/start`)
        .set("Authorization", `Bearer ${lostBots[idx].token}`);
      assert.equal(startV.status, 200);

      const ansV = await request(app)
        .post(`/api/matches/${match.id}/verification/answer`)
        .set("Authorization", `Bearer ${lostBots[idx].token}`)
        .send({ answer: scenarios[idx].secretA });
      assert.equal(ansV.status, 200);
      assert.equal(ansV.body.verified, true);

      const handover = await request(app)
        .post(`/api/matches/${match.id}/handover`)
        .set("Authorization", `Bearer ${lostBots[idx].token}`)
        .send({
          proposedPlaceName: scenarios[idx].area,
          proposedLat: scenarios[idx].lat,
          proposedLng: scenarios[idx].lng,
          proposedTime: new Date(now + 3600000).toISOString(),
        });
      assert.equal(handover.status, 201);
      const hid = handover.body.handover.id;

      await request(app)
        .patch(`/api/handover/${hid}/status`)
        .set("Authorization", `Bearer ${foundBots[idx].token}`)
        .send({ action: "CONFIRM_AVAILABILITY" });

      await request(app)
        .patch(`/api/handover/${hid}/status`)
        .set("Authorization", `Bearer ${lostBots[idx].token}`)
        .send({ action: "CONFIRM_HANDOVER" });

      const doneH = await request(app)
        .patch(`/api/handover/${hid}/status`)
        .set("Authorization", `Bearer ${foundBots[idx].token}`)
        .send({ action: "CONFIRM_HANDOVER" });
      assert.equal(doneH.status, 200);
      assert.equal(doneH.body.handover.status, "COMPLETED");
    }
  });

  it("verifies campus routing across all 7 user-mapped locations and non-student bots", async () => {
    const pairs = [
      { from: [17.53924, 78.91688], to: [17.53886, 78.91704], label: "Entrance -> Library" },
      { from: [17.5394, 78.91608], to: [17.53982, 78.91608], label: "Mess -> Canteen" },
      { from: [17.53888, 78.91618], to: [17.53976, 78.9166], label: "Girls Hostel -> Volleyball Ground" },
      { from: [17.53976, 78.9166], to: [17.54004, 78.91692], label: "Volleyball -> Football Ground" },
    ];

    for (let i = 0; i < pairs.length; i++) {
      const bot = nonStudentBots[i % nonStudentBots.length];
      const r = await request(app)
        .post("/api/campus/route")
        .set("Authorization", `Bearer ${bot.token}`)
        .send({
          originLat: pairs[i].from[0],
          originLng: pairs[i].from[1],
          destinationLat: pairs[i].to[0],
          destinationLng: pairs[i].to[1],
          accessibleOnly: true,
        });
      assert.equal(r.status, 200, `Route failed for ${pairs[i].label}: ${JSON.stringify(r.body)}`);
      assert.ok(r.body.routes[0].totalDistanceMeters > 0);
    }

    // Admin analytics reflects all 15 bots + reports + recoveries
    const analytics = await request(app)
      .get("/api/admin/analytics")
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(analytics.status, 200);
    assert.ok(analytics.body.analytics.recovered >= 10);
    assert.ok(analytics.body.analytics.activeStudents >= 15);
  });
});
