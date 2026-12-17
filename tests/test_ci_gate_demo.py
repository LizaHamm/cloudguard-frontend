import unittest

class PipelineDemo(unittest.TestCase):
    def test_failure(self):
        self.assertTrue(False, "Echec volontaire pour la demonstration CI/CD")
