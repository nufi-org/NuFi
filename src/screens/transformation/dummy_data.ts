type TransformationData = {
  date: string;
  url: string;
  weight: number;
};

export const DUMMY_TRANSFORMATION_DATA: TransformationData[] = [
  {
    date: "2023-12-31",
    url: "",
    weight: 100,
  },
  {
    date: "2024-03-15",
    url: "",
    weight: 93,
  },
  {
    date: "2024-06-14",
    url: "",
    weight: 82,
  },
  {
    date: "2024-08-11",
    url: "",
    weight: 75,
  },
  {
    date: "2024-09-12",
    url: "",
    weight: 68,
  },
  {
    date: "2024-12-11",
    url: "",
    weight: 60,
  },
] as const;
