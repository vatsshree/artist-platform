import { HealthService } from "./health.service";

describe("HealthService", () => {
  it("reports healthy after configured dependencies respond", async () => {
    const database = { checkConnection: jest.fn().mockResolvedValue(undefined) };
    const redis = { checkConnection: jest.fn().mockResolvedValue(undefined) };
    const service = new HealthService(database, redis);

    await expect(service.check()).resolves.toEqual({
      status: "healthy",
      service: "artist-arena-live-backend",
    });
    expect(database.checkConnection).toHaveBeenCalledTimes(1);
    expect(redis.checkConnection).toHaveBeenCalledTimes(1);
  });

  it("does not report healthy when a dependency check fails", async () => {
    const database = { checkConnection: jest.fn().mockRejectedValue(new Error("offline")) };
    const redis = { checkConnection: jest.fn().mockResolvedValue(undefined) };
    const service = new HealthService(database, redis);

    await expect(service.check()).rejects.toThrow("offline");
    expect(redis.checkConnection).not.toHaveBeenCalled();
  });
});
