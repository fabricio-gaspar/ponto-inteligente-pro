import copy
import hashlib
import math
import unittest

from services.uniface.challenge import evaluate_challenge


def make_sample(index, nose_x=48.0):
    return {
        "digest": hashlib.sha256(f"synthetic-frame-{index}".encode()).hexdigest(),
        "face_count": 1,
        "landmarks": [
            [40.0, 20.0],
            [56.0, 20.0],
            [nose_x, 28.0],
            [44.0, 36.0],
            [52.0, 36.0],
        ],
        "real_confidence": 0.95,
        "cosine_similarity": 0.90,
    }


def make_samples(direction="nose_left"):
    middle_nose = 44.0 if direction == "nose_left" else 52.0
    return [make_sample(0), make_sample(1, middle_nose), make_sample(2, 48.5)]


def make_policy():
    # Synthetic values exercise the boundary; they are not recommendations.
    return {
        "min_real_confidence": 0.875,
        "min_cosine_similarity": 0.75,
        "max_neutral_yaw": 0.0625,
        "min_turn_delta": 0.25,
        "max_return_delta": 0.03125,
    }


class ChallengeTest(unittest.TestCase):
    def test_valid_directions_and_inclusive_thresholds(self):
        for direction in ("nose_left", "nose_right"):
            with self.subTest(direction=direction):
                samples = make_samples(direction)
                for sample in samples:
                    sample["real_confidence"] = 0.875
                    sample["cosine_similarity"] = 0.75
                self.assertIs(evaluate_challenge(samples, direction, make_policy()), True)

    def test_score_ranges_follow_the_explicit_policy_without_hidden_defaults(self):
        for confidence, similarity in ((0.0, -1.0), (1.0, 1.0)):
            with self.subTest(confidence=confidence, similarity=similarity):
                samples, policy = make_samples(), make_policy()
                policy["min_real_confidence"] = confidence
                policy["min_cosine_similarity"] = similarity
                for sample in samples:
                    sample["real_confidence"] = confidence
                    sample["cosine_similarity"] = similarity
                self.assertTrue(evaluate_challenge(samples, "nose_left", policy))

    def test_offsets_are_normalized_per_frame(self):
        samples = make_samples("nose_right")
        for sample, scale, dx, dy in zip(samples, (0.5, 2.0, 1.0), (7, -3, 12), (1, 8, -5)):
            sample["landmarks"] = [
                [x * scale + dx, y * scale + dy] for x, y in sample["landmarks"]
            ]
        self.assertTrue(evaluate_challenge(samples, "nose_right", make_policy()))

    def test_turn_is_relative_to_the_first_neutral_frame(self):
        samples = [make_sample(0, 49.0), make_sample(1, 45.0), make_sample(2, 49.0)]
        self.assertTrue(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_wrong_direction_and_insufficient_movement_fail(self):
        self.assertFalse(evaluate_challenge(make_samples("nose_left"), "nose_right", make_policy()))
        samples = make_samples("nose_left")
        samples[1]["landmarks"][2][0] = 44.01
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples[1]["landmarks"][2][0] = 48.0
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_start_and_end_must_be_neutral_and_return_close_to_start(self):
        samples = make_samples()
        samples[0]["landmarks"][2][0] = 49.1
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples = make_samples()
        samples[2]["landmarks"][2][0] = 49.1
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples = make_samples()
        samples[2]["landmarks"][2][0] = 48.75  # Still neutral, but returned too far from start.
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_requires_three_samples_and_a_valid_direction(self):
        for samples in (None, [], make_samples()[:2], make_samples() + [make_sample(3)], "frames"):
            with self.subTest(samples=samples):
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        self.assertTrue(evaluate_challenge(tuple(make_samples()), "nose_left", make_policy()))
        for direction in (None, "left", "nose_left ", "NOSE_LEFT", True):
            with self.subTest(direction=direction):
                self.assertFalse(evaluate_challenge(make_samples(), direction, make_policy()))

    def test_rejects_duplicate_and_invalid_digests(self):
        samples = make_samples()
        samples[1]["digest"] = samples[0]["digest"].upper()
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples = make_samples()
        samples[2]["digest"] = samples[0]["digest"]
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        for digest in (None, b"a" * 64, "a" * 63, "a" * 65, "g" * 64, "ａ" * 64, "a" * 63 + "\n"):
            with self.subTest(digest=digest):
                samples = make_samples()
                samples[0]["digest"] = digest
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples = make_samples()
        samples[1]["digest"] = samples[1]["digest"].upper()
        self.assertTrue(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_replay_across_sessions_is_outside_this_function(self):
        samples = make_samples()
        self.assertTrue(evaluate_challenge(samples, "nose_left", make_policy()))
        # No session ID or replay store is available here: the caller must bind
        # the challenge to a session and reject reuse across evaluations.
        self.assertTrue(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_requires_exactly_one_integer_face_in_every_sample(self):
        for index in range(3):
            for count in (0, 2, -1, True, 1.0, "1", None):
                with self.subTest(index=index, count=count):
                    samples = make_samples()
                    samples[index]["face_count"] = count
                    self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_checks_both_scores_in_every_sample(self):
        for index in range(3):
            for field, value in (("real_confidence", 0.874), ("cosine_similarity", 0.749)):
                with self.subTest(index=index, field=field):
                    samples = make_samples()
                    samples[index][field] = value
                    self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        for field, values in (
            ("real_confidence", (-0.01, 1.01, math.nan, math.inf, -math.inf, True, "0.9", None)),
            ("cosine_similarity", (-1.01, 1.01, math.nan, math.inf, -math.inf, False, "0.9", None)),
        ):
            for value in values:
                with self.subTest(field=field, value=value):
                    samples = make_samples()
                    samples[1][field] = value
                    self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_policy_must_be_complete_finite_and_within_ranges(self):
        self.assertFalse(evaluate_challenge(make_samples(), "nose_left", None))
        self.assertFalse(evaluate_challenge(make_samples(), "nose_left", {}))
        for field in make_policy():
            with self.subTest(missing=field):
                policy = make_policy()
                del policy[field]
                self.assertFalse(evaluate_challenge(make_samples(), "nose_left", policy))
        policy = make_policy()
        policy["unexpected"] = 1
        self.assertFalse(evaluate_challenge(make_samples(), "nose_left", policy))
        bad_values = {
            "min_real_confidence": (-0.1, 1.1, math.nan, math.inf, True, "0.9"),
            "min_cosine_similarity": (-1.1, 1.1, -math.inf, None),
            "max_neutral_yaw": (-0.1, math.inf, False),
            "min_turn_delta": (0, -0.1, math.nan, 10**400),
            "max_return_delta": (-0.1, -math.inf, "0.1"),
        }
        for field, values in bad_values.items():
            for value in values:
                with self.subTest(field=field, value=value):
                    policy = make_policy()
                    policy[field] = value
                    self.assertFalse(evaluate_challenge(make_samples(), "nose_left", policy))

    def test_landmarks_require_five_finite_pairs_and_ordered_eyes(self):
        for landmarks in (None, [], [[0.0, 0.0]] * 4, [[0.0, 0.0]] * 6, "landmarks"):
            with self.subTest(landmarks=landmarks):
                samples = make_samples()
                samples[0]["landmarks"] = landmarks
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        for point in (None, [1], [1, 2, 3], (1, 2), [math.nan, 0], [0, math.inf], [True, 0], ["1", 0]):
            with self.subTest(point=point):
                samples = make_samples()
                samples[1]["landmarks"][4] = point
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        for right_eye_x in (40.0, 39.0):
            with self.subTest(right_eye_x=right_eye_x):
                samples = make_samples()
                samples[1]["landmarks"][1][0] = right_eye_x
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_overflow_and_sample_schema_fail_closed(self):
        samples = make_samples()
        samples[0]["landmarks"][0][0] = -1e308
        samples[0]["landmarks"][1][0] = 1e308
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        samples = make_samples()
        samples[0]["landmarks"][2][0] = 10**400
        self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))
        for modification in ("missing", "extra", "wrong_type"):
            with self.subTest(modification=modification):
                samples = make_samples()
                if modification == "missing":
                    del samples[0]["landmarks"]
                elif modification == "extra":
                    samples[0]["extra"] = 1
                else:
                    samples[0] = None
                self.assertFalse(evaluate_challenge(samples, "nose_left", make_policy()))

    def test_inputs_are_not_mutated(self):
        samples, policy = make_samples(), make_policy()
        before_samples, before_policy = copy.deepcopy(samples), copy.deepcopy(policy)
        self.assertTrue(evaluate_challenge(samples, "nose_left", policy))
        self.assertEqual(samples, before_samples)
        self.assertEqual(policy, before_policy)


if __name__ == "__main__":
    unittest.main()
