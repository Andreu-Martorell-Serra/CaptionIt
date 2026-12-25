package com.captionit.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class ScoreCalculatorTest {

    @Test
    void awardsThousandPointsPerVoteAndBonusWhenAllEligibleVote() {
        List<Integer> players = List.of(1, 2, 3);
        List<Rows.Answer> answers = List.of(new Rows.Answer(10, 1), new Rows.Answer(11, 2));
        List<Rows.Vote> votes = List.of(new Rows.Vote(10, 2), new Rows.Vote(10, 3));

        Map<Integer, Integer> scores = ScoreCalculator.roundScores(players, answers, votes);

        assertEquals(2200, scores.get(1));
        assertEquals(0, scores.get(2));
        assertEquals(0, scores.get(3));
    }

    @Test
    void addsTenPercentBonusWhenMoreThanEightyPercentVote() {
        List<Integer> players = List.of(1, 2);
        List<Rows.Answer> answers = List.of(new Rows.Answer(10, 1), new Rows.Answer(11, 2));
        List<Rows.Vote> votes = List.of(new Rows.Vote(10, 2));

        Map<Integer, Integer> scores = ScoreCalculator.roundScores(players, answers, votes);

        assertEquals(1100, scores.get(1));
        assertEquals(0, scores.get(2));
    }

    @Test
    void eligibleVotersExcludePlayersWhoCannotVoteForAnyoneElse() {
        List<Integer> players = List.of(1, 2);
        List<Rows.Answer> answers = List.of(new Rows.Answer(10, 1));
        List<Rows.Vote> votes = List.of(new Rows.Vote(10, 2));

        Map<Integer, Integer> scores = ScoreCalculator.roundScores(players, answers, votes);

        assertEquals(1100, scores.get(1));
        assertEquals(0, scores.get(2));
    }

    @Test
    void zeroVotesAndNoAnswersStayAtZero() {
        Map<Integer, Integer> scores = ScoreCalculator.roundScores(List.of(1, 2), List.of(), List.of());
        assertEquals(0, scores.get(1));
        assertEquals(0, scores.get(2));
    }
}
