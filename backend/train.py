"""
Trains the hit-song classifier once and saves it to model.pkl.
Run this whenever the dataset changes: python train.py
"""
import joblib
import pandas as pd
from xgboost import XGBClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score

FEATURE_COLS = [
    "danceability", "energy", "loudness", "speechiness",
    "acousticness", "instrumentalness", "liveness",
    "valence", "tempo", "year",
]
HIT_THRESHOLD = 70


def main():
    df = pd.read_csv("songs_normalize.csv")
    df["is_hit"] = (df["popularity"] >= HIT_THRESHOLD).astype(int)

    X = df[FEATURE_COLS]
    y = df["is_hit"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    model = XGBClassifier(n_estimators=100, random_state=42, eval_metric="logloss")
    model.fit(X_train, y_train)

    acc = accuracy_score(y_test, model.predict(X_test))
    print(f"Test accuracy: {acc * 100:.1f}%")

    joblib.dump({"model": model, "features": FEATURE_COLS}, "model.pkl")
    print("Saved model.pkl")


if __name__ == "__main__":
    main()
