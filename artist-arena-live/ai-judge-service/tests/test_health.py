import asyncio
import unittest

from app.main import health_check


class HealthEndpointTests(unittest.TestCase):
    def test_health_response_identifies_ai_judge(self) -> None:
        self.assertEqual(
            asyncio.run(health_check()),
            {
                "status": "healthy",
                "service": "artist-arena-live-ai-judge",
            },
        )


if __name__ == "__main__":
    unittest.main()
