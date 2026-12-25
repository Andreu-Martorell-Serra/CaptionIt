package com.captionit.service;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Puntuació d'una ronda, equivalent a la del joc original però calculada al
 * servidor: 1000 punts per vot; si una resposta rep més del 80 % dels vots
 * elegibles, suma un 10 % extra.
 */
public final class ScoreCalculator {

    private ScoreCalculator() {
    }

    public static Map<Integer, Integer> roundScores(
            List<Integer> playerIds,
            List<Rows.Answer> answers,
            List<Rows.Vote> votes) {
        Map<Integer, Integer> scores = new LinkedHashMap<>();
        for (Integer playerId : playerIds) {
            scores.put(playerId, 0);
        }
        for (Rows.Answer answer : answers) {
            scores.putIfAbsent(answer.userId(), 0);
        }

        Set<Integer> answerIds = new HashSet<>();
        for (Rows.Answer answer : answers) {
            answerIds.add(answer.id());
        }
        Map<Integer, Integer> votesByAnswer = new HashMap<>();
        for (Rows.Vote vote : votes) {
            if (answerIds.contains(vote.answerId())) {
                votesByAnswer.merge(vote.answerId(), 1, Integer::sum);
            }
        }

        for (Rows.Answer answer : answers) {
            int count = votesByAnswer.getOrDefault(answer.id(), 0);
            int points = count * 1000;
            // Ningú no pot votar la seva pròpia resposta: els votants elegibles
            // per a una resposta són la resta de jugadors de la sala.
            int eligibleForAnswer = (int) playerIds.stream()
                    .filter(playerId -> playerId != answer.userId())
                    .count();
            if (eligibleForAnswer > 0 && count / (double) eligibleForAnswer > 0.8) {
                points += (int) Math.floor(points * 0.1);
            }
            scores.merge(answer.userId(), points, Integer::sum);
        }
        return scores;
    }
}
