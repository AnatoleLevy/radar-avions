# Infos des aéroports (branche « infos-aeroports »)

Ce dossier est rempli automatiquement par une tâche planifiée de Claude, toutes les 3 heures.
Elle cherche sur le web les perturbations des grands aéroports (grèves, fermetures, annulations
en masse, tempêtes…) et les écrit dans `airport-news.json`. Le site Radar Avions lit ce fichier
sur GitHub (au plus toutes les 10 minutes) et l'affiche dans la fiche de l'aéroport, rubrique
« Actualités ».

Format :

    {
      "updated": "2026-12-06T15:00:00+01:00",
      "airports": {
        "OERK": [ { "date": "2026-12-06T13:20:00+01:00", "title": "…", "summary": "…",
                    "source": "Reuters", "url": "https://…", "severity": 2 } ]
      }
    }

`severity` : 2 = forte perturbation (fermeture, grève, nombreuses annulations), 1 = modérée.
Les actualités de plus de 36 heures ne sont plus affichées.
