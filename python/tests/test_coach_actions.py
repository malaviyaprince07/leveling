"""Tests for GymTrainerAi master prompt and safe Apply/Edit/Dismiss action parsing."""

from __future__ import annotations

from levelup_core.models.user import UserProfile, UserState
from levelup_core.services.coach_actions import (
    GYMTRAINER_MASTER_PROMPT,
    parse_and_validate_action,
    suggest_action_from_context,
    validate_proposed_action,
)


def _adult() -> UserProfile:
    return UserProfile(name="Aarav", age=25, goal="Build Muscle", dietType="veg", activityLevel="Beginner")


def _teen() -> UserProfile:
    return UserProfile(name="Riya", age=16, goal="Get Fit", dietType="veg", activityLevel="Beginner")


def test_master_prompt_contains_core_safety_and_brand():
    assert "GymTrainerAi" in GYMTRAINER_MASTER_PROMPT
    assert "NEVER count creatine as protein" in GYMTRAINER_MASTER_PROMPT
    assert "under 18" in GYMTRAINER_MASTER_PROMPT


def test_parse_and_strip_valid_action_block():
    raw = (
        "Try 3 controlled sets today and add 250 ml water.\n\n"
        '{"action": "log_quick_water", "amount_ml": 250, "reason": "Stay hydrated"}'
    )
    parsed = parse_and_validate_action(raw, profile=_adult())
    assert parsed["rejected_reason"] is None
    assert parsed["proposed_action"] == {
        "action": "log_quick_water",
        "amount_ml": 250,
        "reason": "Stay hydrated",
    }
    assert "{" not in parsed["text"]


def test_teen_blocks_macro_target_actions():
    action, reason = validate_proposed_action(
        {"action": "adjust_protein_target", "value_g": 120, "reason": "higher"},
        profile=_teen(),
    )
    assert action is None
    assert "under 18" in (reason or "")

    action_carb, reason_carb = validate_proposed_action(
        {"action": "adjust_carb_target", "value_g": 200, "reason": "lower"},
        profile=_teen(),
    )
    assert action_carb is None
    assert "under 18" in (reason_carb or "")


def test_rejects_out_of_range_and_unknown_actions():
    action, _ = validate_proposed_action({"action": "adjust_protein_target", "value_g": 999}, profile=_adult())
    assert action is None
    unknown, _ = validate_proposed_action({"action": "delete_all_data"}, profile=_adult())
    assert unknown is None


def test_suggest_action_respects_red_flags_and_teens():
    state = UserState(proteinToday=60, proteinTarget=100)
    assert suggest_action_from_context("I have chest pain, change to 2 days a week", _adult(), state) is None
    assert suggest_action_from_context("set my protein goal to 120", _teen(), state) is None
    assert suggest_action_from_context("set my protein goal to 120", _adult(), state) == {
        "action": "adjust_protein_target",
        "value_g": 120,
        "reason": "Updated from your request; verify it fits your diet comfortably.",
    }
    assert suggest_action_from_context("I feel burnt out, need a deload", _adult(), state)["action"] == "add_deload_week"
    assert suggest_action_from_context("switch to 4 days a week", _adult(), state)["days_per_week"] == 4
