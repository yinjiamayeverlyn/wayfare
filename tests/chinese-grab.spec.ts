import { test, expect } from "@playwright/test";
import { extract } from "../src/extract";
test("Chinese Grab receipt with summary on one page and venues on the next", () => {
  const { type, f } = extract(
    `Standard (JustGrab)
于接载乘客 12 December 2026
预订号: TEST-CN
总计 RM23.50
Receipt issued by the driver
⻋费 20.00
过路费 3.50
付款⽅式
Cash 23.50
您的⾏程
15.3 km • 25 mins
[Page 2]
⋮
lot 7 ，鹅唛路 附近
1:05PM
8 ， Alpha 2 路， Taman Example
1:30PM
Grab Malaysia
Office address`,
    "Other",
    "test.pdf",
  );
  expect(type).toBe("Grab");
  expect(f).toMatchObject({
    from: "Lot 7, near Jalan Gombak",
    to: "8, Jalan Alpha 2, Taman Example",
    date: "2026-12-12",
    time: "13:05",
    arrival: "13:30",
    tripKm: "15.3",
    durationMin: "25",
    ref: "TEST-CN",
    method: "Cash",
    fare: "20.00",
    toll: "3.50",
    amount: "23.50",
  });
});
test("Chinese Grab time, units and payment labels leave an estimate unclaimed", () => {
  const { f } = extract(
    `Grab
2026年12月22日
预估车费 RM45.00
Receipt issued by the driver
付款方式
现金
您的行程
15.3 公里 • 25 分钟
Mall
下午1:05
Station
下午1:30`,
    "Grab",
    "test.png",
  );
  expect(f).toMatchObject({
    method: "Cash",
    time: "13:05",
    arrival: "13:30",
    tripKm: "15.3",
    durationMin: "25",
  });
  expect(f.amount).toBeUndefined();
  expect(f.ref).toBeUndefined();
});
